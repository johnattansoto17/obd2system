import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { VehicleInfoService } from '../server/src/vehicleInfoService';

test('VehicleInfoService decodifica VIN, consulta Recalls NHTSA y cachea en SQLite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'obd-vin-test-'));
  const dbPath = join(dir, 'obdsystem.db');
  let fetchCalls = 0;

  const fakeFetch: typeof fetch = async (input) => {
    fetchCalls += 1;
    const url = String(input);
    if (url.includes('vpic.nhtsa.dot.gov')) {
      return new Response(
        JSON.stringify({
          Results: [
            {
              Make: 'NISSAN',
              Model: 'Sentra',
              ModelYear: '2019',
              EngineCylinders: '4',
              DisplacementL: '1.8',
              FuelTypePrimary: 'Gasoline',
              TransmissionStyle: 'Continuously Variable Transmission (CVT)',
              DriveType: 'FWD/Front-Wheel Drive',
              BodyClass: 'Sedan/Saloon',
              PlantCountry: 'MEXICO',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        results: [
          {
            NHTSACampaignNumber: '20V123000',
            Component: 'FUEL SYSTEM, GASOLINE',
            Summary: 'Posible falla en bomba de gasolina.',
            Consequence: 'El motor puede apagarse.',
            Remedy: 'Reemplazar bomba sin costo.',
            ReportReceivedDate: '12/03/2020',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const service = new VehicleInfoService({ dbFilePath: dbPath, fetchImpl: fakeFetch });
  try {
    // VIN inválido es rechazado
    await assert.rejects(() => service.lookupVin('12345'), /17 caracteres/);

    // Primera consulta golpea vPIC + Recalls (2 llamadas)
    const first = await service.lookupVin('3n1ab7ap7ky248910');
    assert.equal(first.cached, false);
    assert.equal(fetchCalls, 2);
    assert.equal(first.profile.make, 'NISSAN');
    assert.equal(first.profile.model, 'Sentra');
    assert.equal(first.profile.year, 2019);
    assert.equal(first.profile.displacementL, 1.8);
    assert.equal(first.recalls.length, 1);
    assert.equal(first.recalls[0]?.campaignNumber, '20V123000');

    // Segunda consulta sale instantánea desde SQLite sin volver a llamar fetch
    const second = await service.lookupVin('3N1AB7AP7KY248910');
    assert.equal(second.cached, true);
    assert.equal(fetchCalls, 2);
  } finally {
    service.close();
    await rm(dir, { recursive: true, force: true });
  }
});
