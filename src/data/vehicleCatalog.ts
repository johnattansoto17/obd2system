/**
 * Catálogo local de referencia técnica (capacidades, aceite, combustible, cabina y versiones)
 * para vehículos comunes en México / Norteamérica.
 *
 * Nota: los valores son referencias de fábrica típicas por versión; pueden variar según
 * año exacto, configuración de cabina, batea o paquete de remolque.
 */

export interface VehicleOilSpec {
  viscosity: string;
  specStandard: string;
  capacityLiters: number;
  intervalKm: number;
  filterRef: string;
}

export interface VehicleTrimSpec {
  id: string;
  familyKey: string;
  familyLabel: string;
  make: string;
  model: string;
  trim: string;
  displayName: string;
  yearRange: string;
  bodyClass: string;
  cabType: string;
  engineLabel: string;
  displacementL: number;
  cylinders: number;
  horsepower: number;
  torqueNm: number;
  drivetrain: string;
  transmission: string;
  fuelType: string;
  fuelTankLiters: number;
  cityKmL: number;
  highwayKmL: number;
  oil: VehicleOilSpec;
  coolantSpec: string;
  coolantLiters: number;
  tirePressurePsi: string;
  batterySpec: string;
  notes?: string;
}

export const DEFAULT_TRIM_ID = 'chev_silverado_lt_1500_v8';

export const VEHICLE_CATALOG: readonly VehicleTrimSpec[] = [
  // =========================================================================
  // CHEVROLET SILVERADO 1500 (variantes principales + familia GM)
  // =========================================================================
  {
    id: 'chev_silverado_lt_1500_v8',
    familyKey: 'chevrolet_silverado',
    familyLabel: 'Chevrolet Silverado',
    make: 'Chevrolet',
    model: 'Silverado 1500',
    trim: 'LT 1500 V8',
    displayName: 'Chevrolet Silverado LT 1500 V8',
    yearRange: '2014–2025',
    bodyClass: 'Pickup',
    cabType: 'Doble Cabina',
    engineLabel: '5.3L V8 EcoTec3 (L83/L84)',
    displacementL: 5.3,
    cylinders: 8,
    horsepower: 355,
    torqueNm: 519,
    drivetrain: '4x2 / 4x4',
    transmission: 'Automática 6/8/10 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 98,
    cityKmL: 6.8,
    highwayKmL: 9.8,
    oil: {
      viscosity: '0W-20',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 7.6,
      intervalKm: 8000,
      filterRef: 'ACDelco PF63 / PF63E',
    },
    coolantSpec: 'GM Dex-Cool 50/50 (Naranja)',
    coolantLiters: 14.5,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo H7 / 48 (730–800 CCA)',
    notes: 'Versión doble cabina más común. En años 2019+ usa 0W-20 dexos1; modelos 2007–2013 usan 5W-30 (5.7 L).',
  },
  {
    id: 'chev_silverado_rst_1500_v8',
    familyKey: 'chevrolet_silverado',
    familyLabel: 'Chevrolet Silverado',
    make: 'Chevrolet',
    model: 'Silverado 1500',
    trim: 'RS / RST 1500 V8',
    displayName: 'Chevrolet Silverado RS 1500 V8',
    yearRange: '2019–2025',
    bodyClass: 'Pickup',
    cabType: 'Doble Cabina',
    engineLabel: '5.3L V8 EcoTec3 (o 6.2L opc.)',
    displacementL: 5.3,
    cylinders: 8,
    horsepower: 355,
    torqueNm: 519,
    drivetrain: '4x4',
    transmission: 'Automática 8/10 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 91,
    cityKmL: 6.5,
    highwayKmL: 9.4,
    oil: {
      viscosity: '0W-20',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 7.6,
      intervalKm: 8000,
      filterRef: 'ACDelco PF63',
    },
    coolantSpec: 'GM Dex-Cool 50/50',
    coolantLiters: 14.5,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo H7 (800 CCA)',
  },
  {
    id: 'chev_silverado_custom_v6',
    familyKey: 'chevrolet_silverado',
    familyLabel: 'Chevrolet Silverado',
    make: 'Chevrolet',
    model: 'Silverado 1500',
    trim: 'Custom / WT V6',
    displayName: 'Chevrolet Silverado V6 4.3L',
    yearRange: '2014–2021',
    bodyClass: 'Pickup',
    cabType: 'Cabina Regular / Doble',
    engineLabel: '4.3L V6 EcoTec3 (LV3)',
    displacementL: 4.3,
    cylinders: 6,
    horsepower: 285,
    torqueNm: 413,
    drivetrain: '4x2 / 4x4',
    transmission: 'Automática 6 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 98,
    cityKmL: 7.5,
    highwayKmL: 10.6,
    oil: {
      viscosity: '5W-30',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 5.7,
      intervalKm: 8000,
      filterRef: 'ACDelco PF63',
    },
    coolantSpec: 'GM Dex-Cool 50/50',
    coolantLiters: 12.8,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo 48 / H6 (680 CCA)',
  },
  {
    id: 'chev_silverado_hc_1500_v8',
    familyKey: 'chevrolet_silverado',
    familyLabel: 'Chevrolet Silverado',
    make: 'Chevrolet',
    model: 'Silverado 1500',
    trim: 'High Country 6.2L V8',
    displayName: 'Chevrolet Silverado High Country 6.2L',
    yearRange: '2019–2025',
    bodyClass: 'Pickup',
    cabType: 'Doble Cabina (Crew Cab)',
    engineLabel: '6.2L V8 EcoTec3 (L87)',
    displacementL: 6.2,
    cylinders: 8,
    horsepower: 420,
    torqueNm: 624,
    drivetrain: '4x4',
    transmission: 'Automática 10 vel.',
    fuelType: 'Gasolina Premium (91+ oct.)',
    fuelTankLiters: 91,
    cityKmL: 6.0,
    highwayKmL: 8.6,
    oil: {
      viscosity: '0W-20',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 7.6,
      intervalKm: 8000,
      filterRef: 'ACDelco PF63',
    },
    coolantSpec: 'GM Dex-Cool 50/50',
    coolantLiters: 15.1,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo H7 (800 CCA)',
  },
  {
    id: 'chev_silverado_trailboss_v8',
    familyKey: 'chevrolet_silverado',
    familyLabel: 'Chevrolet Silverado',
    make: 'Chevrolet',
    model: 'Silverado 1500',
    trim: 'Trail Boss Z71 V8',
    displayName: 'Chevrolet Silverado Trail Boss Z71',
    yearRange: '2019–2025',
    bodyClass: 'Pickup Off-Road',
    cabType: 'Doble Cabina (Crew Cab)',
    engineLabel: '5.3L V8 EcoTec3',
    displacementL: 5.3,
    cylinders: 8,
    horsepower: 355,
    torqueNm: 519,
    drivetrain: '4x4 con reductora',
    transmission: 'Automática 10 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 91,
    cityKmL: 6.2,
    highwayKmL: 8.5,
    oil: {
      viscosity: '0W-20',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 7.6,
      intervalKm: 8000,
      filterRef: 'ACDelco PF63',
    },
    coolantSpec: 'GM Dex-Cool 50/50',
    coolantLiters: 14.5,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo H7 (800 CCA)',
  },

  // =========================================================================
  // CHEVROLET CAPTIVA (la de tu papá + variantes)
  // =========================================================================
  {
    id: 'chev_captiva_premier_15t',
    familyKey: 'chevrolet_captiva',
    familyLabel: 'Chevrolet Captiva',
    make: 'Chevrolet',
    model: 'Captiva',
    trim: 'Premier 1.5L Turbo',
    displayName: 'Chevrolet Captiva Premier 1.5T',
    yearRange: '2022–2025',
    bodyClass: 'SUV',
    cabType: 'SUV 7 pasajeros',
    engineLabel: '1.5L Turbo I4 (LJO)',
    displacementL: 1.5,
    cylinders: 4,
    horsepower: 144,
    torqueNm: 250,
    drivetrain: 'Tracción delantera (FWD)',
    transmission: 'Automática CVT',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 52,
    cityKmL: 10.6,
    highwayKmL: 14.8,
    oil: {
      viscosity: '5W-30',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 4.0,
      intervalKm: 10000,
      filterRef: 'Referencia GM 1.5T (confirmar en manual)',
    },
    coolantSpec: 'GM Dex-Cool 50/50 (Naranja)',
    coolantLiters: 6.8,
    tirePressurePsi: '32 / 32 PSI',
    batterySpec: 'Grupo 47 / H5 (590 CCA)',
    notes: 'Versión moderna de 3 filas vendida en México. Por ser motor turbo, respeta cambios puntuales con aceite sintético.',
  },
  {
    id: 'chev_captiva_lt_15t',
    familyKey: 'chevrolet_captiva',
    familyLabel: 'Chevrolet Captiva',
    make: 'Chevrolet',
    model: 'Captiva',
    trim: 'LT 1.5L Turbo',
    displayName: 'Chevrolet Captiva LT 1.5T',
    yearRange: '2022–2025',
    bodyClass: 'SUV',
    cabType: 'SUV 5 / 7 pasajeros',
    engineLabel: '1.5L Turbo I4',
    displacementL: 1.5,
    cylinders: 4,
    horsepower: 144,
    torqueNm: 250,
    drivetrain: 'Tracción delantera (FWD)',
    transmission: 'Automática CVT',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 52,
    cityKmL: 10.8,
    highwayKmL: 15.0,
    oil: {
      viscosity: '5W-30',
      specStandard: 'dexos1 Gen 3 sintético',
      capacityLiters: 4.0,
      intervalKm: 10000,
      filterRef: 'Referencia GM 1.5T',
    },
    coolantSpec: 'GM Dex-Cool 50/50',
    coolantLiters: 6.8,
    tirePressurePsi: '32 / 32 PSI',
    batterySpec: 'Grupo 47 / H5 (590 CCA)',
  },
  {
    id: 'chev_captiva_sport_24',
    familyKey: 'chevrolet_captiva',
    familyLabel: 'Chevrolet Captiva',
    make: 'Chevrolet',
    model: 'Captiva Sport',
    trim: 'Sport 2.4L Ecotec',
    displayName: 'Chevrolet Captiva Sport 2.4L',
    yearRange: '2008–2015',
    bodyClass: 'SUV',
    cabType: 'SUV 5 pasajeros',
    engineLabel: '2.4L I4 Ecotec (LE5/LEA)',
    displacementL: 2.4,
    cylinders: 4,
    horsepower: 182,
    torqueNm: 233,
    drivetrain: 'FWD / AWD',
    transmission: 'Automática 6 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 65,
    cityKmL: 8.5,
    highwayKmL: 12.2,
    oil: {
      viscosity: '5W-30',
      specStandard: 'dexos1 sintético',
      capacityLiters: 4.7,
      intervalKm: 8000,
      filterRef: 'ACDelco PF457G (cartucho)',
    },
    coolantSpec: 'GM Dex-Cool 50/50',
    coolantLiters: 8.2,
    tirePressurePsi: '32 / 32 PSI',
    batterySpec: 'Grupo 48 / H6 (660 CCA)',
  },

  // =========================================================================
  // CHRYSLER TOWN & COUNTRY
  // =========================================================================
  {
    id: 'chrysler_town_country_36',
    familyKey: 'chrysler_town_country',
    familyLabel: 'Chrysler Town & Country',
    make: 'Chrysler',
    model: 'Town & Country',
    trim: 'Touring 3.6L V6',
    displayName: 'Chrysler Town & Country Touring V6',
    yearRange: '2011–2016',
    bodyClass: 'Minivan',
    cabType: 'Minivan 7 pasajeros',
    engineLabel: '3.6L V6 Pentastar',
    displacementL: 3.6,
    cylinders: 6,
    horsepower: 283,
    torqueNm: 353,
    drivetrain: 'FWD',
    transmission: 'Automática 6 vel. (62TE)',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 75,
    cityKmL: 7.2,
    highwayKmL: 10.6,
    oil: {
      viscosity: '5W-20',
      specStandard: 'MS-6395 (sintético/mezcla)',
      capacityLiters: 5.6,
      intervalKm: 8000,
      filterRef: 'Mopar MO-349 (2014+: MO-349)',
    },
    coolantSpec: 'OAT Púrpura (2013+) / HOAT Naranja (2011–12)',
    coolantLiters: 11.4,
    tirePressurePsi: '36 / 36 PSI',
    batterySpec: 'Grupo 65 / H7 (730 CCA)',
  },

  // =========================================================================
  // FORD F-150 / LOBO
  // =========================================================================
  {
    id: 'ford_f150_xlt_v8',
    familyKey: 'ford_f150',
    familyLabel: 'Ford F-150 / Lobo',
    make: 'Ford',
    model: 'F-150',
    trim: 'XLT 5.0L V8',
    displayName: 'Ford F-150 XLT 5.0L V8',
    yearRange: '2015–2024',
    bodyClass: 'Pickup',
    cabType: 'Doble Cabina',
    engineLabel: '5.0L V8 Coyote',
    displacementL: 5.0,
    cylinders: 8,
    horsepower: 395,
    torqueNm: 542,
    drivetrain: '4x2 / 4x4',
    transmission: 'Automática 6/10 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 98,
    cityKmL: 6.7,
    highwayKmL: 9.5,
    oil: {
      viscosity: '5W-30',
      specStandard: 'Ford WSS-M2C961-A1',
      capacityLiters: 7.3,
      intervalKm: 8000,
      filterRef: 'Motorcraft FL-500S',
    },
    coolantSpec: 'Motorcraft Yellow OAT',
    coolantLiters: 15.0,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo H7 (800 CCA)',
  },
  {
    id: 'ford_f150_ecoboost_v6',
    familyKey: 'ford_f150',
    familyLabel: 'Ford F-150 / Lobo',
    make: 'Ford',
    model: 'F-150',
    trim: 'Lobo / Lariat 3.5L EcoBoost',
    displayName: 'Ford F-150 3.5L EcoBoost V6',
    yearRange: '2015–2024',
    bodyClass: 'Pickup',
    cabType: 'Doble Cabina',
    engineLabel: '3.5L V6 Twin-Turbo EcoBoost',
    displacementL: 3.5,
    cylinders: 6,
    horsepower: 400,
    torqueNm: 678,
    drivetrain: '4x4',
    transmission: 'Automática 10 vel.',
    fuelType: 'Gasolina Regular / Premium',
    fuelTankLiters: 98,
    cityKmL: 7.2,
    highwayKmL: 10.2,
    oil: {
      viscosity: '5W-30',
      specStandard: 'Ford WSS-M2C961-A1 sintético',
      capacityLiters: 5.7,
      intervalKm: 8000,
      filterRef: 'Motorcraft FL-500S',
    },
    coolantSpec: 'Motorcraft Yellow OAT',
    coolantLiters: 15.4,
    tirePressurePsi: '35 / 35 PSI',
    batterySpec: 'Grupo H7 (800 CCA)',
  },

  // =========================================================================
  // VEHÍCULOS DE LOS ESCENARIOS DEMO (Honda Accord, Nissan Sentra, Mazda 3)
  // =========================================================================
  {
    id: 'honda_accord_exl_v6',
    familyKey: 'honda_accord',
    familyLabel: 'Honda Accord',
    make: 'Honda',
    model: 'Accord',
    trim: 'EX-L 3.0L V6',
    displayName: 'Honda Accord EX-L 3.0L V6',
    yearRange: '2003–2007',
    bodyClass: 'Sedán',
    cabType: 'Sedán 5 pasajeros',
    engineLabel: '3.0L V6 i-VTEC (J30A4)',
    displacementL: 3.0,
    cylinders: 6,
    horsepower: 240,
    torqueNm: 287,
    drivetrain: 'FWD',
    transmission: 'Automática 5 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 65,
    cityKmL: 8.9,
    highwayKmL: 12.8,
    oil: {
      viscosity: '5W-20',
      specStandard: 'API SP sintético',
      capacityLiters: 4.2,
      intervalKm: 8000,
      filterRef: 'Honda 15400-PLM-A02',
    },
    coolantSpec: 'Honda Type 2 Azul 50/50',
    coolantLiters: 6.4,
    tirePressurePsi: '32 / 30 PSI',
    batterySpec: 'Grupo 24F / 35',
  },
  {
    id: 'nissan_sentra_sr_20',
    familyKey: 'nissan_sentra',
    familyLabel: 'Nissan Sentra',
    make: 'Nissan',
    model: 'Sentra',
    trim: 'Advance / SR 1.8L',
    displayName: 'Nissan Sentra Advance 1.8L',
    yearRange: '2013–2019',
    bodyClass: 'Sedán',
    cabType: 'Sedán 5 pasajeros',
    engineLabel: '1.8L I4 (MRA8DE)',
    displacementL: 1.8,
    cylinders: 4,
    horsepower: 129,
    torqueNm: 174,
    drivetrain: 'FWD',
    transmission: 'Automática CVT',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 50,
    cityKmL: 12.3,
    highwayKmL: 16.5,
    oil: {
      viscosity: '0W-20',
      specStandard: 'API SP / ILSAC GF-6A',
      capacityLiters: 4.0,
      intervalKm: 8000,
      filterRef: 'Nissan 15208-65F0E',
    },
    coolantSpec: 'Nissan Long Life Azul',
    coolantLiters: 6.5,
    tirePressurePsi: '33 / 33 PSI',
    batterySpec: 'Grupo 35 (550 CCA)',
  },
  {
    id: 'mazda_3_sport_25',
    familyKey: 'mazda_3',
    familyLabel: 'Mazda 3',
    make: 'Mazda',
    model: 'Mazda3',
    trim: 'i Sport 2.5L',
    displayName: 'Mazda 3 i Sport 2.5L',
    yearRange: '2019–2024',
    bodyClass: 'Sedán / Hatchback',
    cabType: '5 pasajeros',
    engineLabel: '2.5L I4 Skyactiv-G',
    displacementL: 2.5,
    cylinders: 4,
    horsepower: 186,
    torqueNm: 252,
    drivetrain: 'FWD',
    transmission: 'Automática 6 vel.',
    fuelType: 'Gasolina Regular (87 oct.)',
    fuelTankLiters: 51,
    cityKmL: 11.4,
    highwayKmL: 15.8,
    oil: {
      viscosity: '0W-20',
      specStandard: 'API SP sintético',
      capacityLiters: 4.5,
      intervalKm: 10000,
      filterRef: 'Mazda PY8W-14-302',
    },
    coolantSpec: 'Mazda FL22 Verde',
    coolantLiters: 7.5,
    tirePressurePsi: '36 / 36 PSI',
    batterySpec: 'Grupo 35 (520 CCA)',
  },
];

export function getTrimById(id: string | null | undefined): VehicleTrimSpec {
  if (id) {
    const found = VEHICLE_CATALOG.find((t) => t.id === id);
    if (found) return found;
  }
  return VEHICLE_CATALOG[0]!;
}

/**
 * Devuelve todas las variantes hermanas de la misma familia (por ejemplo,
 * todas las versiones de Silverado o todas las versiones de Captiva).
 */
export function getSiblingTrims(trim: VehicleTrimSpec): VehicleTrimSpec[] {
  return VEHICLE_CATALOG.filter((t) => t.familyKey === trim.familyKey);
}

/**
 * Devuelve una lista representativa de 1 modelo por familia para cambio rápido de auto.
 */
export function getCatalogFamilies(): VehicleTrimSpec[] {
  const seen = new Set<string>();
  const out: VehicleTrimSpec[] = [];
  for (const item of VEHICLE_CATALOG) {
    if (!seen.has(item.familyKey)) {
      seen.add(item.familyKey);
      out.push(item);
    }
  }
  return out;
}

/**
 * Intenta detectar automáticamente el mejor perfil del catálogo usando el VIN o datos NHTSA.
 */
export function matchTrimFromVin(
  vin: string | null | undefined,
  hint?: { make?: string | null; model?: string | null; cylinders?: string | number | null }
): VehicleTrimSpec | null {
  const cleanVin = (vin ?? '').trim().toUpperCase();
  // Coincidencia directa para los 3 escenarios demo
  if (cleanVin === '1HGCM82633A004352') return getTrimById('honda_accord_exl_v6');
  if (cleanVin === '3N1AB7AP7KY248910') return getTrimById('nissan_sentra_sr_20');
  if (cleanVin === 'JM1BPAMM5L1164208') return getTrimById('mazda_3_sport_25');

  const hay = `${hint?.make ?? ''} ${hint?.model ?? ''}`.toLowerCase();
  const cyl = hint?.cylinders ? Number(hint.cylinders) : null;

  if (hay.includes('silverado') || hay.includes('cheyenne')) {
    if (cyl === 6) return getTrimById('chev_silverado_custom_v6');
    return getTrimById('chev_silverado_lt_1500_v8');
  }
  if (hay.includes('captiva')) return getTrimById('chev_captiva_premier_15t');
  if (hay.includes('town') || hay.includes('country')) {
    return getTrimById('chrysler_town_country_36');
  }
  if (hay.includes('f-150') || hay.includes('f150') || hay.includes('lobo')) {
    if (cyl === 6) return getTrimById('ford_f150_ecoboost_v6');
    return getTrimById('ford_f150_xlt_v8');
  }
  if (hay.includes('accord')) return getTrimById('honda_accord_exl_v6');
  if (hay.includes('sentra')) return getTrimById('nissan_sentra_sr_20');
  if (hay.includes('mazda3') || hay.includes('mazda 3')) return getTrimById('mazda_3_sport_25');

  return null;
}
