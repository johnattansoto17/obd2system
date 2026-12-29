import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSiblingTrims,
  getTrimById,
  matchTrimFromVin,
} from '../src/data/vehicleCatalog';
import { InMemoryStorageAdapter } from '../src/services/ScanHistoryService';
import { VehicleProfileService } from '../src/services/VehicleProfileService';
import { buildVehicleSummaryText } from '../src/utils/vehicleSummaryText';

test('Catálogo de vehículos resuelve variantes Silverado, Captiva y detección por VIN', () => {
  const lt = getTrimById('chev_silverado_lt_1500_v8');
  assert.equal(lt.displayName, 'Chevrolet Silverado LT 1500 V8');
  assert.equal(lt.fuelTankLiters, 98);
  assert.equal(lt.oil.capacityLiters, 7.6);

  const siblings = getSiblingTrims(lt);
  assert.ok(siblings.length >= 4);
  assert.ok(siblings.some((s) => s.id === 'chev_silverado_rst_1500_v8'));
  assert.ok(siblings.some((s) => s.id === 'chev_silverado_custom_v6'));

  const captiva = matchTrimFromVin(null, { make: 'Chevrolet', model: 'Captiva' });
  assert.equal(captiva?.id, 'chev_captiva_premier_15t');
  assert.equal(captiva?.fuelTankLiters, 52);

  const silveradoV6 = matchTrimFromVin(null, {
    make: 'Chevrolet',
    model: 'Silverado 1500',
    cylinders: 6,
  });
  assert.equal(silveradoV6?.id, 'chev_silverado_custom_v6');

  const accord = matchTrimFromVin('1HGCM82633A004352');
  assert.equal(accord?.id, 'honda_accord_exl_v6');
});

test('VehicleProfileService persiste odómetro, aceite y apodo, y buildVehicleSummaryText calcula litros y cambio', async () => {
  const service = new VehicleProfileService(new InMemoryStorageAdapter());
  const saved = await service.saveProfile({
    key: 'TESTVIN1234567890',
    trimId: 'chev_silverado_lt_1500_v8',
    nickname: 'Mi Silverado',
    odometerKm: 124500,
    lastOilChangeKm: 120000,
  });
  assert.equal(saved.odometerKm, 124500);

  const loaded = await service.loadAll();
  assert.equal(loaded.profiles['TESTVIN1234567890']?.nickname, 'Mi Silverado');

  const summary = buildVehicleSummaryText({
    trim: getTrimById('chev_silverado_lt_1500_v8'),
    profile: saved,
    vin: 'TESTVIN1234567890',
    report: null,
    permanentDtcs: [],
    sensorReadings: {
      '012F': {
        pid: '012F',
        label: 'Nivel de tanque de combustible',
        value: 25,
        unit: '%',
        rawHex: '41 2F 40',
        timestamp: Date.now(),
      },
      '0131': {
        pid: '0131',
        label: 'Distancia desde último borrado',
        value: 340,
        unit: 'km',
        rawHex: '41 31 01 54',
        timestamp: Date.now(),
      },
    },
    isDemoMode: false,
  });

  assert.match(summary, /Chevrolet Silverado LT 1500 V8/);
  assert.match(summary, /Mi Silverado/);
  assert.match(summary, /24\.5 L restantes/); // 98 * 25% = 24.5 L
  assert.match(summary, /en 3,500 km/); // 8000 - (124500 - 120000) = 3500 km
  assert.match(summary, /340 km/);
});
