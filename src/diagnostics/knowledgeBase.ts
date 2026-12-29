import type { UrgencyLevel, VehicleZone } from '../types/obd';

export interface RecommendedActionPlan {
  /** Paso 1: Qué revisar o medir primero antes de desarmar o gastar */
  inspeccionarPrimero: readonly string[];
  /** Paso 2: Componentes que se pueden limpiar/mantener antes de reemplazar */
  sePuedeLimpiar: readonly string[];
  /** Paso 3: Piezas a reponer únicamente si la falla persiste tras inspección y limpieza */
  reemplazarSiPersiste: readonly string[];
  /** Paso 4: Semáforo de urgencia operativa */
  urgencia: UrgencyLevel;
  /** Guía clara para el conductor sobre si puede seguir conduciendo */
  consejoConduccion: string;
}

export interface DtcKnowledgeEntry {
  code: string;
  titulo: string;
  explicacionClara: string;
  sintomasComunes: readonly string[];
  zonaPrincipal: VehicleZone;
  zonasSecundarias: readonly VehicleZone[];
  planDeAccion: RecommendedActionPlan;
}

/**
 * Construye entradas detalladas y coherentes para fallas de encendido por cilindro (P0301–P0308).
 */
function buildCylinderMisfireEntry(cylinder: number): DtcKnowledgeEntry {
  const code = `P030${cylinder}`;
  const swapTarget = cylinder === 1 ? 2 : cylinder - 1;
  return {
    code,
    titulo: `Falla de encendido detectada en el Cilindro ${cylinder}`,
    explicacionClara: `El cilindro número ${cylinder} no está completando la combustión en cada ciclo. Suele deberse a chispa débil (bujía o bobina), inyector sucio/fallando, fuga de vacío localizada o pérdida de compresión/sincronización.`,
    sintomasComunes: [
      'Vibración o temblor rítmico del motor en ralentí',
      'Pérdida de potencia al arrancar o subir pendientes',
      'Posible olor a gasolina cruda, cascabeleo leve o Check Engine parpadeando',
    ],
    zonaPrincipal: 'encendido',
    zonasSecundarias: ['combustible', 'distribucion_vvt', 'escape_o2'],
    planDeAccion: {
      inspeccionarPrimero: [
        `Inspeccionar visualmente la bujía del cilindro ${cylinder} (desgaste de electrodo, carbón húmedo o aceite en el pozo).`,
        `Hacer prueba cruzada sin costo: intercambiar la bobina del cilindro ${cylinder} con la del cilindro ${swapTarget} y verificar si el código migra a P030${swapTarget}.`,
        `Revisar arnés, conector y pulsos del inyector del cilindro ${cylinder}; escuchar si hay ruidos metálicos o cascabeleo anormal.`,
      ],
      sePuedeLimpiar: [
        `Limpiar conector eléctrico de la bobina e inyector del cilindro ${cylinder} y secar humedad o aceite del pozo de la bujía.`,
        `Limpiar inyector del cilindro ${cylinder} en banco ultrasónico si la chispa y compresión están correctas.`,
      ],
      reemplazarSiPersiste: [
        `Bobina de encendido del cilindro ${cylinder} únicamente si la falla migró en la prueba cruzada.`,
        'Bujía (recomendado cambiar juego completo) o empaque de tapa de punterías si había aceite en el pozo.',
        `Inyector del cilindro ${cylinder} tras descartar encendido y comprobar compresión del cilindro.`,
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Atención urgente. Si sientes vibración fuerte, pérdida marcada de potencia o el Check Engine parpadea, detén la marcha pronto para evitar fundir el convertidor catalítico.',
    },
  };
}

interface O2FaultVariant {
  offset: number;
  label: string;
  explanation: string;
  extraInspect: string;
  urgency: UrgencyLevel;
}

const O2_FAULT_VARIANTS: readonly O2FaultVariant[] = [
  {
    offset: 0,
    label: 'Falla en circuito del sensor de oxígeno',
    explanation:
      'La ECU detecta una anomalía eléctrica en la señal del sensor de oxígeno, afectando la lectura de gases de escape.',
    extraInspect: 'Revisar continuidad, tierra y estado térmico del cableado cerca del tubo de escape.',
    urgency: 'amarillo',
  },
  {
    offset: 1,
    label: 'Voltaje bajo en circuito del sensor de oxígeno',
    explanation:
      'La señal permanece demasiado baja (< 0.1–0.2 V), lo que indica cortocircuito a tierra, fuga de escape/vacío o mezcla persistentemente pobre.',
    extraInspect: 'Descartar primero fugas de escape antes del sensor o mezcla pobre real (P0171/P0174) antes de sustituir el sensor.',
    urgency: 'amarillo',
  },
  {
    offset: 2,
    label: 'Voltaje alto en circuito del sensor de oxígeno',
    explanation:
      'La señal permanece anormalmente alta (> 0.9–1.2 V), usualmente por cortocircuito a voltaje, mezcla demasiado rica o sensor contaminado.',
    extraInspect: 'Verificar que no exista fuga en inyectores, presión excesiva de combustible o cortocircuito en el arnés.',
    urgency: 'amarillo',
  },
  {
    offset: 3,
    label: 'Respuesta lenta del sensor de oxígeno',
    explanation:
      'El sensor tarda demasiado en alternar entre mezcla rica y pobre; suele deberse a hollín/contaminación por aceite o refrigerante, fuga en escape o envejecimiento del elemento.',
    extraInspect: 'Inspeccionar fugas de escape cercanas al sensor y comprobar si hay consumo de aceite o humo.',
    urgency: 'amarillo',
  },
  {
    offset: 4,
    label: 'Sin actividad detectada en sensor de oxígeno',
    explanation:
      'El voltaje del sensor permanece fijo (~0.45 V) sin responder a cambios de aceleración, indicando circuito abierto, conector sulfatado o sensor agotado.',
    extraInspect: 'Comprobar fusible de sensores O2, pines del conector y voltaje de referencia de la ECU.',
    urgency: 'amarillo',
  },
  {
    offset: 5,
    label: 'Falla en circuito del calentador del sensor de oxígeno',
    explanation:
      'La resistencia interna de precalentamiento del sensor no alcanza la temperatura de trabajo rápida al encender en frío (causa frecuente: fusible quemado, cable dañado o resistencia abierta).',
    extraInspect: 'Medir resistencia del calentador del sensor (usualmente 4–15 Ohms en frío) y revisar fusible/relevador de calentadores O2.',
    urgency: 'amarillo',
  },
];

/**
 * Genera de forma limpia y consistente todos los códigos de sensores de oxígeno
 * SAE J2012 de Banco 1 (P0130–P0147) y Banco 2 (P0150–P0161).
 */
function buildO2SensorCatalog(): Record<string, DtcKnowledgeEntry> {
  const entries: Record<string, DtcKnowledgeEntry> = {};

  const groups: ReadonlyArray<{
    baseNumber: number;
    bank: 1 | 2;
    sensor: 1 | 2 | 3;
    positionLabel: string;
  }> = [
    { baseNumber: 130, bank: 1, sensor: 1, positionLabel: 'Banco 1 Sensor 1 (Delantero / Pre-catalizador)' },
    { baseNumber: 136, bank: 1, sensor: 2, positionLabel: 'Banco 1 Sensor 2 (Trasero / Post-catalizador)' },
    { baseNumber: 142, bank: 1, sensor: 3, positionLabel: 'Banco 1 Sensor 3 (Post-catalizador secundario)' },
    { baseNumber: 150, bank: 2, sensor: 1, positionLabel: 'Banco 2 Sensor 1 (Delantero / Pre-catalizador)' },
    { baseNumber: 156, bank: 2, sensor: 2, positionLabel: 'Banco 2 Sensor 2 (Trasero / Post-catalizador)' },
  ];

  for (const group of groups) {
    for (const variant of O2_FAULT_VARIANTS) {
      const code = `P0${group.baseNumber + variant.offset}`;
      const isUpstream = group.sensor === 1;
      entries[code] = {
        code,
        titulo: `${variant.label} — ${group.positionLabel}`,
        explicacionClara: `${variant.explanation} Ubicación: ${group.positionLabel}. ${
          isUpstream
            ? 'Este sensor regula directamente el ajuste de combustible (Fuel Trim).'
            : 'Este sensor monitorea la eficiencia del convertidor catalítico.'
        }`,
        sintomasComunes: isUpstream
          ? [
              'Aumento en el consumo de gasolina',
              'Ralentí irregular u olor más fuerte en el escape',
              'Luz Check Engine encendida',
            ]
          : [
              'Testigo Check Engine encendido',
              'Posible aparición conjunta de P0420/P0430 y rechazo en verificación de emisiones',
            ],
        zonaPrincipal: 'escape_o2',
        zonasSecundarias: isUpstream ? ['combustible', 'electrico'] : ['electrico'],
        planDeAccion: {
          inspeccionarPrimero: [
            variant.extraInspect,
            'Revisar visualmente el cableado del sensor buscando zonas quemadas por contacto con el escape, rozaduras o conectores flojos.',
            'Verificar si existen códigos de mezcla (P017x) o misfire (P030x) que estén ensuciando o falseando la lectura del sensor.',
          ],
          sePuedeLimpiar: [
            'Desconectar y limpiar los pines del arnés del sensor O2 con limpiador de contactos dieléctrico (asegurar ausencia de aceite/humedad en el conector).',
            'Corregir primero fugas de escape o fallas de mezcla antes de condenar el sensor.',
          ],
          reemplazarSiPersiste: [
            'Fusible o tramo de cableado dañado si se detectó circuito abierto o corto.',
            `Sensor de oxígeno ${group.positionLabel} (preferir marca OEM como Denso/NTK/Bosch para evitar falsos códigos) si las pruebas eléctricas confirman falla interna.`,
          ],
          urgencia: variant.urgency,
          consejoConduccion:
            'Puedes conducir con precaución al taller; si notas humo negro, vibración o pérdida de fuerza, reduce recorridos para no sobrecargar el catalizador.',
        },
      };
    }
  }

  return entries;
}

/**
 * Base de conocimiento estructurada de códigos DTC OBD-II / SAE J2012 en español claro.
 * Prioriza siempre inspección -> limpieza -> reemplazo y advierte señales críticas.
 */
export const DTC_KNOWLEDGE_BASE: Record<string, DtcKnowledgeEntry> = {
  // ============================================================================
  // MEZCLA, AIRE, COMBUSTIBLE, MAF, ECT Y TPS
  // ============================================================================
  P0171: {
    code: 'P0171',
    titulo: 'Mezcla demasiado pobre (Banco 1)',
    explicacionClara:
      'El motor está recibiendo más aire del que la computadora calcula o menos combustible del necesario. Para compensarlo, la ECU inyecta gasolina extra (+Fuel Trim).',
    sintomasComunes: [
      'Ralentí ligeramente inestable o acelerado',
      'Pérdida de respuesta al pisar el acelerador o tironeos leves',
      'Consumo irregular y posible cascabeleo bajo carga en casos severos',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['combustible', 'escape_o2'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Inspeccionar ducto de admisión y mangueras de vacío buscando grietas, desconexiones o silbidos de aire.',
        'Verificar sellado de la caja del filtro de aire y estado de la válvula PCV.',
        'Revisar valores en vivo de STFT, LTFT y sensor MAF en ralentí y a 2500 RPM; prestar atención si hay cascabeleo al acelerar.',
      ],
      sePuedeLimpiar: [
        'Limpiar el sensor MAF exclusivamente con limpiador dieléctrico específico para MAF (dejar secar completamente).',
        'Limpiar cuerpo de aceleración y conector eléctrico del sensor MAF.',
      ],
      reemplazarSiPersiste: [
        'Mangueras de vacío/admisión agrietadas o válvula PCV trabada abierta.',
        'Sensor MAF si su lectura en g/s sigue fuera de rango tras la limpieza.',
        'Sensor de oxígeno delantero (B1S1) o bomba/regulador de combustible si la presión de riel es baja.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Puedes conducir de forma moderada hacia el taller; evita aceleraciones bruscas o subidas exigentes (especialmente si notas cascabeleo o falta de fuerza).',
    },
  },
  P0172: {
    code: 'P0172',
    titulo: 'Mezcla demasiado rica (Banco 1)',
    explicacionClara:
      'El motor está recibiendo exceso de combustible o insuficiente aire en el Banco 1. La computadora intenta compensarlo recortando la inyección (Fuel Trim muy negativo).',
    sintomasComunes: [
      'Humo negro por el escape y olor fuerte a gasolina cruda',
      'Alto consumo de combustible y bujías ennegrecidas',
      'Ralentí pesado, jaloneos o pérdida de potencia',
    ],
    zonaPrincipal: 'combustible',
    zonasSecundarias: ['admision', 'escape_o2'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar de inmediato si el filtro de aire está saturado/obstruido o si existe restricción en el ducto de admisión.',
        'Observar lecturas en vivo de MAF (si marca más g/s de lo normal en ralentí), ECT (si reporta motor frío siempre) y Fuel Trim negativo.',
        'Verificar válvula de purga EVAP (si queda trabada abierta succiona vapores de gasolina) y presión de combustible en el riel; vigilar humo negro o dilución de aceite con gasolina.',
      ],
      sePuedeLimpiar: [
        'Limpiar el sensor MAF con spray dieléctrico específico para MAF y limpiar cuerpo de aceleración.',
        'Limpiar conectores del sensor MAF, ECT y sensores de oxígeno; realizar limpieza ultrasónica de inyectores si gotean.',
      ],
      reemplazarSiPersiste: [
        'Filtro de aire obstruido o válvula de purga EVAP atascada abierta.',
        'Regulador de presión de combustible o inyector con fuga interna.',
        'Sensor MAF o sensor de oxígeno delantero (B1S1) solo tras confirmar con pruebas en vivo.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Atender pronto. Si sale humo negro denso, olor intenso a gasolina o pérdida fuerte de potencia, evita recorridos largos para no dañar el catalizador ni contaminar el aceite.',
    },
  },
  P0174: {
    code: 'P0174',
    titulo: 'Mezcla demasiado pobre (Banco 2)',
    explicacionClara:
      'La bancada 2 del motor (motores V6/V8) detecta exceso de aire o falta de combustible respecto a la relación estequiométrica ideal.',
    sintomasComunes: [
      'Jaloneo leve o falta de respuesta al acelerar',
      'Ralentí áspero o vibración leve',
      'Encendido de luz Check Engine',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['combustible', 'escape_o2'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar fugas de vacío compartidas (ducto principal de admisión, empaque de múltiple y manguera del booster de freno).',
        'Comparar Fuel Trim del Banco 1 vs Banco 2 para determinar si es fuga común o aislada en Banco 2.',
      ],
      sePuedeLimpiar: [
        'Limpiar sensor MAF con limpiador específico y revisar sus pines de conexión.',
      ],
      reemplazarSiPersiste: [
        'Empaque de múltiple de admisión, manguera de vacío dañada o sensor MAF.',
        'Inyectores obstruidos o bomba de combustible con baja presión.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Atender pronto; evita exigir alta potencia al motor hasta corregir la mezcla.',
    },
  },
  P0175: {
    code: 'P0175',
    titulo: 'Mezcla demasiado rica (Banco 2)',
    explicacionClara:
      'El Banco 2 recibe exceso de gasolina o falta de aire, forzando a la ECU a reducir el pulso de inyección (Fuel Trim negativo alto).',
    sintomasComunes: [
      'Humo oscuro por el escape y olor a combustible',
      'Consumo elevado de gasolina',
      'Ralentí inestable o pérdida de fuerza',
    ],
    zonaPrincipal: 'combustible',
    zonasSecundarias: ['admision', 'escape_o2'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar filtro de aire obstruido y comprobar si también existe P0172 (si ambos bancos están ricos, la causa es común: MAF, presión de gasolina o EVAP).',
        'Medir presión de combustible y revisar fugas en inyectores del Banco 2.',
      ],
      sePuedeLimpiar: [
        'Limpiar sensor MAF con spray dieléctrico específico, cuerpo de aceleración y conectores eléctricos.',
      ],
      reemplazarSiPersiste: [
        'Filtro de aire, válvula EVAP, regulador de presión o inyector con fuga en el Banco 2.',
        'Sensor O2 B2S1 o MAF solo si se valida lectura errónea en escáner.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Agenda revisión pronto y evita trayectos largos si percibes humo negro o fuerte olor a gasolina.',
    },
  },
  P0101: {
    code: 'P0101',
    titulo: 'Rango o rendimiento fuera de especificación del sensor MAF',
    explicacionClara:
      'La cantidad de aire que reporta el sensor MAF no coincide con la que el motor debería aspirar según sus RPM y apertura del acelerador.',
    sintomasComunes: [
      'Aceleración lenta o ahogamiento al pisar el pedal',
      'Humo negro ocasional o consumo irregular',
      'Ralentí inestable',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['combustible'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar si el filtro de aire está saturado, húmedo o mal colocado.',
        'Buscar fugas de aire entre el sensor MAF y el cuerpo de aceleración.',
        'Comprobar voltaje de alimentación y tierra en el conector del MAF.',
      ],
      sePuedeLimpiar: [
        'Limpiar cuidadosamente el elemento sensor del MAF con spray limpiador especial para MAF.',
        'Limpiar los contactos eléctricos del arnés del MAF.',
      ],
      reemplazarSiPersiste: [
        'Filtro de aire obstruido o ducto fisurado.',
        'Sensor MAF completo (preferir OEM/equivalente de calidad).',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Se puede circular con precaución al taller; el motor puede consumir más gasolina o responder lento.',
    },
  },
  P0102: {
    code: 'P0102',
    titulo: 'Entrada baja en circuito del sensor MAF',
    explicacionClara:
      'La señal eléctrica del sensor de flujo de aire (MAF) está por debajo del voltaje mínimo esperado, usualmente por fusible abierto, cable roto, conector flojo o sensor contaminado/dañado.',
    sintomasComunes: [
      'Pérdida marcada de potencia o motor que se apaga al acelerar',
      'Ralentí inestable y dificultad de arranque',
      'Humo negro ocasional al entrar en mapa de respaldo',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['electrico', 'combustible'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Verificar que el conector del MAF esté bien encajado y revisar fusibles de alimentación del sensor (12V / 5V) y tierra.',
        'Inspeccionar el cableado del MAF buscando cables pelados o cortados por vibración.',
      ],
      sePuedeLimpiar: [
        'Limpiar pines del conector con limpiador de contactos y limpiar el filamento del MAF con spray específico para MAF.',
      ],
      reemplazarSiPersiste: [
        'Fusible/arnés dañado si falta alimentación o tierra.',
        'Sensor MAF si recibe alimentación correcta pero sigue entregando señal cercana a 0 g/s.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Conduce con cautela hacia diagnóstico; el motor puede sentirse sin fuerza o apagarse en altos.',
    },
  },
  P0103: {
    code: 'P0103',
    titulo: 'Entrada alta en circuito del sensor MAF',
    explicacionClara:
      'El sensor MAF envía una señal de voltaje/frecuencia excesivamente alta a la ECU, provocando cálculos erróneos de inyección (generalmente mezcla rica).',
    sintomasComunes: [
      'Humo negro por el escape y alto consumo de combustible',
      'Tironeos o ahogamiento del motor al acelerar',
      'Ralentí brusco',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['electrico', 'combustible'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Inspeccionar el conector y cableado del MAF buscando cortocircuito a voltaje o pines doblados/húmedos.',
        'Verificar lectura en vivo de MAF con switch en ON y motor apagado (debe marcar ~0 g/s).',
      ],
      sePuedeLimpiar: [
        'Limpiar conector del MAF con spray dieléctrico y limpiar el sensor con limpiador específico para MAF.',
      ],
      reemplazarSiPersiste: [
        'Reparar corto en cableado del sensor.',
        'Reemplazar sensor MAF si marca flujo alto incluso con el motor apagado.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Evita recorridos largos si sale humo negro o el motor se ahoga al acelerar.',
    },
  },
  P0116: {
    code: 'P0116',
    titulo: 'Rango o rendimiento del sensor de temperatura de refrigerante (ECT)',
    explicacionClara:
      'La lectura de temperatura del motor cambia de forma ilógica o demasiado lenta respecto al tiempo de encendido, confundiendo el cálculo de mezcla y activación de ventiladores.',
    sintomasComunes: [
      'Dificultad de arranque en frío o caliente',
      'Ventiladores del radiador encendiendo fuera de tiempo',
      'Mayor consumo de combustible',
    ],
    zonaPrincipal: 'enfriamiento',
    zonasSecundarias: ['combustible', 'electrico'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar nivel de anticongelante (en frío) y descartar bolsas de aire en el sistema de enfriamiento.',
        'Comparar PID 0105 en frío contra la temperatura ambiente (deben coincidir ±5 °C) y verificar que suba de forma gradual hasta ~88–95 °C.',
      ],
      sePuedeLimpiar: [
        'Limpiar conector eléctrico del sensor ECT y purgar el circuito si el anticongelante está sucio u oxidado.',
      ],
      reemplazarSiPersiste: [
        'Termostato si la temperatura real no alcanza rango de operación.',
        'Sensor ECT si su lectura salta bruscamente o no coincide con un termómetro infrarrojo.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Vigila el indicador de temperatura en el tablero y detente de inmediato si sube hacia zona roja o ves vapor.',
    },
  },
  P0117: {
    code: 'P0117',
    titulo: 'Entrada baja en circuito del sensor ECT (lectura de temperatura extrema)',
    explicacionClara:
      'El circuito del sensor ECT marca voltaje muy bajo (cortocircuito a tierra o sensor dañado), haciendo creer a la ECU que el motor está extremadamente caliente aunque esté frío.',
    sintomasComunes: [
      'Motoventiladores encendidos permanentemente incluso en frío',
      'Arranque difícil en frío y ralentí inestable',
      'Indicador de temperatura en el máximo o errático',
    ],
    zonaPrincipal: 'enfriamiento',
    zonasSecundarias: ['electrico', 'combustible'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Confirmar primero que el motor NO esté realmente sobrecalentado (sin vapor, nivel de anticongelante correcto).',
        'Inspeccionar el conector y cableado del sensor ECT buscando cables pelados tocando metal/tierra.',
      ],
      sePuedeLimpiar: [
        'Limpiar y secar el conector del sensor ECT con limpiador de contactos.',
      ],
      reemplazarSiPersiste: [
        'Reparar cortocircuito en el arnés del sensor.',
        'Reemplazar sensor ECT si al desconectarlo la lectura en escáner cae a -40 °C (confirmando cableado sano).',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Comprueba visualmente que no exista sobrecalentamiento real antes de circular; sin lectura fiable de temperatura corres riesgo de no notar un calentamiento real.',
    },
  },
  P0118: {
    code: 'P0118',
    titulo: 'Entrada alta en circuito del sensor ECT (circuito abierto / -40 °C)',
    explicacionClara:
      'El circuito del sensor ECT está abierto o desconectado, haciendo creer a la computadora que el motor está congelado (-40 °C), lo que provoca exceso de gasolina y fallas de encendido en caliente.',
    sintomasComunes: [
      'Consumo excesivo de gasolina y humo negro por mezcla muy rica',
      'Dificultad para arrancar con el motor caliente',
      'Motoventiladores activados por modo de emergencia',
    ],
    zonaPrincipal: 'enfriamiento',
    zonasSecundarias: ['electrico', 'combustible'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Verificar que el conector del sensor ECT esté conectado firmemente y sin cables rotos.',
        'Revisar PID 0105 en vivo (si marca -40 °C constantes confirma circuito abierto).',
      ],
      sePuedeLimpiar: [
        'Limpiar terminales sulfatadas u oxidadas en el conector del sensor ECT.',
      ],
      reemplazarSiPersiste: [
        'Reparar cable interrumpido del arnés ECT o reemplazar el sensor ECT.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Atender pronto: la ECU no puede monitorear la temperatura real del motor y puede enriquecer en exceso la mezcla.',
    },
  },
  P0122: {
    code: 'P0122',
    titulo: 'Voltaje bajo en sensor de posición de acelerador / mariposa (TPS/APP "A")',
    explicacionClara:
      'La señal del sensor que mide cuánto pisas el acelerador o qué tanto abre la mariposa cayó por debajo del umbral mínimo, limitando frecuentemente la potencia del motor.',
    sintomasComunes: [
      'Pérdida súbita de respuesta del acelerador o modo de protección (limp mode)',
      'Ralentí inestable o cambios bruscos de transmisión automática',
      'Testigo de Check Engine y/o control de aceleración encendidos',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['electrico'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar conector del cuerpo de aceleración / pedal electrónico buscando humedad, pines flojos o cableado tenso.',
        'Monitorear PID 0111 (TPS) pisando gradualmente el acelerador con switch ON y motor apagado para detectar caídas a 0%.',
      ],
      sePuedeLimpiar: [
        'Limpiar el cuerpo de aceleración (mariposa carbonizada) con limpiador específico y limpiar conectores con spray dieléctrico.',
      ],
      reemplazarSiPersiste: [
        'Sensor TPS / pedal APP o cuerpo de aceleración electrónico tras verificar referencia de 5V y tierra.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Precaución alta: el vehículo puede perder respuesta del acelerador de forma inesperada. Evita autopistas y acude a revisión.',
    },
  },
  P0123: {
    code: 'P0123',
    titulo: 'Voltaje alto en sensor de posición de acelerador / mariposa (TPS/APP "A")',
    explicacionClara:
      'La señal del sensor de posición de mariposa o pedal supera el voltaje máximo normal (~4.7–5.0 V), usualmente por pérdida de tierra del sensor, corto a 5V o pista interna dañada.',
    sintomasComunes: [
      'Ralentí muy acelerado o aceleración errática',
      'Entrada en modo de potencia reducida',
      'Jaloneos al soltar o presionar el acelerador',
    ],
    zonaPrincipal: 'admision',
    zonasSecundarias: ['electrico'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Comprobar tierra y señal de 5V en el conector del cuerpo de aceleración / TPS.',
        'Verificar en vivo si el PID 0111 queda trabado cerca del 100% sin pisar el pedal.',
      ],
      sePuedeLimpiar: [
        'Limpiar el cuerpo de aceleración y rociar limpiador de contactos en el conector del TPS/cuerpo electrónico.',
      ],
      reemplazarSiPersiste: [
        'Reparar tierra abierta del circuito TPS o reemplazar sensor TPS / cuerpo de aceleración.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Precaución alta: puede causar aceleración irregular o pérdida súbita de potencia. Llevar con cuidado a servicio.',
    },
  },
  P0128: {
    code: 'P0128',
    titulo: 'Temperatura de refrigerante por debajo del rango del termostato',
    explicacionClara:
      'El motor tarda demasiado en alcanzar su temperatura normal de trabajo (~85–95 °C), generalmente porque el termostato quedó parcialmente abierto.',
    sintomasComunes: [
      'Aguja de temperatura baja en carretera',
      'Calefacción de cabina tibia',
      'Ligero incremento en consumo de gasolina',
    ],
    zonaPrincipal: 'enfriamiento',
    zonasSecundarias: ['combustible'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar nivel de anticongelante en depósito y radiador (en frío).',
        'Monitorear temperatura en vivo (PID 0105) durante 10 minutos de manejo; si no supera 75–80 °C, confirma termostato abierto.',
      ],
      sePuedeLimpiar: [
        'Limpiar conector eléctrico del sensor de temperatura de refrigerante (ECT) y realizar purga si el anticongelante está oxidado.',
      ],
      reemplazarSiPersiste: [
        'Termostato con su empaque y rellenar con anticongelante especificado.',
        'Sensor ECT únicamente si su lectura en frío difiere mucho de la temperatura ambiente.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'El vehículo puede conducirse sin riesgo inmediato de sobrecalentamiento, pero conviene repararlo para evitar mayor consumo y desgaste en frío.',
    },
  },
  P0148: {
    code: 'P0148',
    titulo: 'Error en entrega de combustible (caudal/presión)',
    explicacionClara:
      'El sistema de inyección no logra suministrar el volumen o presión de combustible solicitado por la computadora bajo demanda.',
    sintomasComunes: [
      'Pérdida de potencia al acelerar o ahogamiento en subidas',
      'Arranque prolongado o tirones en marcha',
    ],
    zonaPrincipal: 'combustible',
    zonasSecundarias: ['electrico'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Medir presión en riel de combustible y revisar estado del filtro de gasolina.',
        'Verificar relevador, fusible y voltaje de alimentación de la bomba de combustible.',
      ],
      sePuedeLimpiar: [
        'Limpiar conectores eléctricos de la bomba, sensor de presión de riel e inyectores.',
      ],
      reemplazarSiPersiste: [
        'Filtro de combustible obstruido, regulador de presión o bomba de combustible.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Evita viajes largos o rebases exigentes; existe riesgo de pérdida súbita de potencia.',
    },
  },
  P0149: {
    code: 'P0149',
    titulo: 'Error de sincronización de inyección de combustible',
    explicacionClara:
      'El momento de inyección calculado no coincide con la referencia real de rotación del motor (frecuente en sistemas diésel o inyección directa).',
    sintomasComunes: [
      'Humo anormal por el escape y pérdida de fuerza',
      'Cascabeleo o ruido áspero de combustión y arranque difícil',
    ],
    zonaPrincipal: 'combustible',
    zonasSecundarias: ['distribucion_vvt'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar si hay códigos acompañantes de CKP/CMP (P0335/P0340) y verificar calidad del combustible (agua o contaminación).',
        'Inspeccionar presión de bomba de alta/baja y arnés del actuador de sincronización.',
      ],
      sePuedeLimpiar: [
        'Drenar agua del filtro separador (si aplica) y limpiar conectores eléctricos de bomba y sensores de posición.',
      ],
      reemplazarSiPersiste: [
        'Filtro de combustible, solenoide de avance/presión o bomba de inyección tras diagnóstico en banco.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Detén la exigencia al motor si escuchas cascabeleo fuerte o ves humo denso; requiere diagnóstico técnico pronto.',
    },
  },
  P0217: {
    code: 'P0217',
    titulo: 'Condición de sobrecalentamiento del motor',
    explicacionClara:
      'La temperatura del refrigerante superó el umbral seguro de operación. Existe riesgo grave de daño en empaque de culata o deformación de cabeza de motor.',
    sintomasComunes: [
      'Indicador de temperatura en zona roja',
      'Vapor en el cofre o ventiladores al máximo',
      'Pérdida de potencia o cascabeleo por exceso de temperatura',
    ],
    zonaPrincipal: 'enfriamiento',
    zonasSecundarias: [],
    planDeAccion: {
      inspeccionarPrimero: [
        'Detener el motor y dejar enfriar completamente antes de abrir el tapón del radiador.',
        'Revisar fugas visibles de anticongelante, nivel en depósito, banda de accesorios y activación de motoventiladores.',
      ],
      sePuedeLimpiar: [
        'Limpiar aletas externas del radiador si están obstruidas por lodo/insectos y revisar conectores de relevadores del ventilador.',
      ],
      reemplazarSiPersiste: [
        'Termostato trabado cerrado, bomba de agua, manguera con fuga, tapón de radiador o motoventilador defectuoso.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'DETÉN el vehículo en un lugar seguro cuanto antes. No conduzcas un motor sobrecalentado.',
    },
  },

  // ============================================================================
  // ENCENDIDO Y CILINDROS (P0300 – P0308)
  // ============================================================================
  P0300: {
    code: 'P0300',
    titulo: 'Fallas de encendido aleatorias / múltiples cilindros',
    explicacionClara:
      'Varios cilindros están fallando al quemar la mezcla de aire y combustible de manera irregular, provocando vibraciones y gasolina sin quemar hacia el escape.',
    sintomasComunes: [
      'Vibración notoria del motor en ralentí o al acelerar',
      'Pérdida marcada de potencia, jaloneos o cascabeleo',
      'Olor a combustible crudo por el escape o luz Check Engine parpadeando',
    ],
    zonaPrincipal: 'encendido',
    zonasSecundarias: ['combustible', 'distribucion_vvt', 'escape_o2'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar si existen códigos adicionales de cilindros específicos (P0301–P0308), sincronización (P001x/P0340/P0335) o mezcla (P017x).',
        'Inspeccionar estado de bujías, fugas grandes de vacío y medir presión de combustible en el riel.',
      ],
      sePuedeLimpiar: [
        'Limpiar conectores de bobinas, cuerpo de aceleración y sensor MAF con limpiadores específicos.',
      ],
      reemplazarSiPersiste: [
        'Juego de bujías desgastadas, bobinas con fugas de chispa, bomba/filtro de combustible o empaques de admisión con fuga.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Evita conducir si sientes vibración fuerte, ruidos anormales o el Check Engine parpadea: la gasolina sin quemar puede destruir el catalizador rápidamente.',
    },
  },
  P0301: buildCylinderMisfireEntry(1),
  P0302: buildCylinderMisfireEntry(2),
  P0303: buildCylinderMisfireEntry(3),
  P0304: buildCylinderMisfireEntry(4),
  P0305: buildCylinderMisfireEntry(5),
  P0306: buildCylinderMisfireEntry(6),
  P0307: buildCylinderMisfireEntry(7),
  P0308: buildCylinderMisfireEntry(8),

  // ============================================================================
  // SINCRONIZACIÓN, VVT Y DISTRIBUCIÓN (P0011, P0012, P0014, P0015, P0335, P0340)
  // ============================================================================
  P0011: {
    code: 'P0011',
    titulo: 'Posición del árbol de levas de admisión "A" sobre-adelantada (Banco 1 - VVT)',
    explicacionClara:
      'El árbol de levas de admisión permanece más adelantado de lo solicitado por la ECU, usualmente por aceite degradado/bajo o válvula de control de aceite (OCV) atascada.',
    sintomasComunes: [
      'Ralentí áspero o vibración en bajas RPM',
      'Ruido metálico o traqueteo breve al encender en frío',
      'Mayor consumo de gasolina y pérdida de respuesta',
    ],
    zonaPrincipal: 'distribucion_vvt',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar de inmediato nivel, color y viscosidad del aceite de motor (el sistema VVT opera hidráulicamente con aceite).',
        'Inspeccionar conector, cableado y resistencia del solenoide VVT de admisión; escuchar si hay cascabeleo de cadena.',
      ],
      sePuedeLimpiar: [
        'Desmontar y limpiar válvula solenoide VVT de admisión y su malla filtrante de aceite.',
        'Hacer cambio de aceite y filtro con especificación exacta del fabricante si el aceite está sucio.',
      ],
      reemplazarSiPersiste: [
        'Solenoide actuador VVT (OCV) de admisión.',
        'Engrane variador VVT (phaser) o kit de cadena de distribución si el desfase mecánico continúa con presión de aceite correcta.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Verifica primero el nivel de aceite antes de conducir; si escuchas golpeteo o cascabeleo metálico fuerte, no conduzcas el vehículo.',
    },
  },
  P0012: {
    code: 'P0012',
    titulo: 'Posición del árbol de levas de admisión "A" sobre-retrasada (Banco 1 - VVT)',
    explicacionClara:
      'El árbol de levas de admisión no logra adelantarse cuando la ECU lo ordena. Con frecuencia se debe a baja presión de aceite, cedazo VVT tapado por lodos o solenoide OCV trabado.',
    sintomasComunes: [
      'Pérdida notoria de torque y arranque pesado',
      'Ralentí muy inestable o fallas de encendido acompañantes',
      'Posible ruido metálico en la parte superior/frontal del motor',
    ],
    zonaPrincipal: 'distribucion_vvt',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Medir nivel y estado del aceite de motor de inmediato; comprobar si la luz de presión de aceite parpadea en ralentí.',
        'Probar resistencia y accionamiento del solenoide VVT de admisión.',
      ],
      sePuedeLimpiar: [
        'Limpiar solenoide actuador VVT (OCV) y malla filtrante de aceite; renovar aceite y filtro OEM.',
        'Limpiar conectores eléctricos del actuador VVT y sensor CMP.',
      ],
      reemplazarSiPersiste: [
        'Solenoide actuador VVT (OCV) de admisión.',
        'Variador VVT (phaser), tensor o cadena de distribución si persiste tras verificar buena presión de aceite.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'No exigir altas revoluciones y revisar el nivel de aceite antes de encender; si hay golpeteo metálico o falla fuerte, usar grúa.',
    },
  },
  P0014: {
    code: 'P0014',
    titulo: 'Posición del árbol de levas de escape "B" sobre-adelantada (Banco 1 - VVT)',
    explicacionClara:
      'El árbol de levas de escape no retorna a su posición base solicitada por la ECU debido a lodos en el aceite o atascamiento del solenoide VVT de escape.',
    sintomasComunes: [
      'Ralentí inestable y vibración leve',
      'Disminución de rendimiento de combustible y pérdida de potencia',
    ],
    zonaPrincipal: 'distribucion_vvt',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Medir nivel y estado del aceite de motor.',
        'Probar activación, cableado y resistencia del solenoide VVT de escape.',
      ],
      sePuedeLimpiar: [
        'Limpiar el solenoide VVT de escape y su cedazo de aceite; cambiar aceite y filtro si está degradado.',
      ],
      reemplazarSiPersiste: [
        'Solenoide VVT (OCV) de escape o variador VVT si persiste con presión de aceite nominal.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Comprueba el nivel de aceite de inmediato y programa servicio pronto sin exigir el motor.',
    },
  },
  P0015: {
    code: 'P0015',
    titulo: 'Posición del árbol de levas de escape "B" sobre-retrasada (Banco 1 - VVT)',
    explicacionClara:
      'El sistema de distribución variable (VVT) no logra adelantar a tiempo el árbol de levas de escape del Banco 1. Con mucha frecuencia es causado por aceite bajo/sucio o un solenoide actuador VVT (OCV) atascado por barniz o lodos.',
    sintomasComunes: [
      'Ralentí brusco o inestable, especialmente en caliente',
      'Pérdida de torque en bajas RPM y consumo elevado',
      'Posible ruido metálico breve o cascabeleo al encender en frío',
    ],
    zonaPrincipal: 'distribucion_vvt',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Verificar de inmediato el nivel, color y fecha del último cambio de aceite (el VVT funciona con presión hidráulica de aceite).',
        'Revisar cableado, conector y resistencia (usualmente 6–12 Ohms) del solenoide actuador VVT de escape (Banco 1).',
        'Confirmar que el sensor de posición de árbol de levas (CMP) esté firme y sin virutas metálicas.',
      ],
      sePuedeLimpiar: [
        'Desmontar y limpiar el solenoide VVT (OCV) y su filtro/cedazo de malla con limpiador de partes para remover lodos de aceite.',
        'Realizar cambio de aceite y filtro con la viscosidad exacta especificada por el fabricante.',
      ],
      reemplazarSiPersiste: [
        'Solenoide actuador VVT (válvula de control de aceite OCV) del árbol de escape.',
        'Sensor CMP de escape o, si la presión de aceite es correcta, engrane variador VVT (phaser) / kit de cadena de distribución.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Revisar nivel de aceite antes de volver a encender. No exigir altas revoluciones hasta diagnosticar el sistema VVT para evitar desgaste prematuro de la distribución.',
    },
  },
  P0335: {
    code: 'P0335',
    titulo: 'Falla en circuito del sensor de posición de cigüeñal (CKP "A")',
    explicacionClara:
      'La computadora perdió o recibe de forma errática la señal principal de giro del cigüeñal (CKP), indispensable para disparar chispa e inyección sincronizadas.',
    sintomasComunes: [
      'El motor da marcha pero no enciende o se apaga repentinamente en circulación',
      'Tacómetro (RPM) cae a cero de golpe o falla severa de encendido',
      'Arranque muy largo e intermitente en caliente',
    ],
    zonaPrincipal: 'distribucion_vvt',
    zonasSecundarias: ['encendido', 'electrico'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Revisar el conector y cableado del sensor CKP (suele exponerse a calor, aceite y vibración en la parte baja del bloque).',
        'Verificar si la rueda fónica/reluctor tiene dientes dañados o exceso de limadura metálica adherida al sensor.',
      ],
      sePuedeLimpiar: [
        'Retirar el sensor CKP y limpiar cuidadosamente aceite, lodo o partículas metálicas de su punta magnética; limpiar conector con spray dieléctrico.',
      ],
      reemplazarSiPersiste: [
        'Sensor de posición de cigüeñal (CKP) — preferir repuesto OEM para evitar lecturas erráticas en caliente.',
        'Reparar arnés blindado si hay señal intermitente al mover el cableado.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Urgencia ALTA: el motor puede apagarse de golpe en plena marcha perdiendo asistencia de dirección/frenos. Evita conducir hasta repararlo.',
    },
  },
  P0340: {
    code: 'P0340',
    titulo: 'Falla en circuito del sensor de posición de árbol de levas (CMP "A" Banco 1)',
    explicacionClara:
      'La ECU no recibe una señal consistente del sensor de árbol de levas (CMP), afectando la sincronización secuencial de inyectores, encendido y sistema VVT.',
    sintomasComunes: [
      'Arranque tardado o dificultad para encender',
      'Tironeos, pérdida de potencia o apagones ocasionales',
      'Fallas de encendido acompañantes y Check Engine encendido',
    ],
    zonaPrincipal: 'distribucion_vvt',
    zonasSecundarias: ['encendido', 'electrico'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Inspeccionar conector, seguro y cableado del sensor CMP buscando aceite filtrado o cables quebradizos por calor.',
        'Comprobar voltaje de alimentación/tierra del sensor y verificar si existen códigos VVT o cadena estirada acompañantes.',
      ],
      sePuedeLimpiar: [
        'Limpiar aceite y residuos metálicos de la punta del sensor CMP y limpiar su conector eléctrico con spray dieléctrico.',
      ],
      reemplazarSiPersiste: [
        'Sensor CMP (preferir OEM) si el voltaje de alimentación y cableado están correctos.',
        'Verificar sincronización de cadena/banda de tiempo si el código reaparece con sensor nuevo.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Atender pronto: puede provocar que el motor no vuelva a arrancar o se apague inesperadamente.',
    },
  },

  // ============================================================================
  // SENSORES DE OXÍGENO (P0130–P0161) Y CATALIZADOR (P0420 / P0430)
  // ============================================================================
  ...buildO2SensorCatalog(),

  P0420: {
    code: 'P0420',
    titulo: 'Eficiencia del sistema catalizador por debajo del umbral (Banco 1)',
    explicacionClara:
      'El convertidor catalítico del Banco 1 no está reduciendo emisiones como se espera según los sensores de oxígeno delantero y trasero. NO significa automáticamente que debas cambiar el catalizador de inmediato: fugas de escape, sensores O2 lentos o fallas previas de mezcla/encendido generan este mismo código.',
    sintomasComunes: [
      'Testigo Check Engine encendido sin síntomas evidentes al inicio',
      'Olor a azufre/huevo podrido o pérdida de potencia en subidas si el monolito está tapado',
      'Rechazo en prueba de verificación vehicular',
    ],
    zonaPrincipal: 'escape_o2',
    zonasSecundarias: ['combustible', 'encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'NO reemplazar el catalizador sin descartar antes fugas en múltiple, empaques o tubo flexible de escape antes del sensor O2 trasero.',
        'Verificar y corregir PRIMERO cualquier falla de encendido (P030x) o mezcla (P017x) activa o pendiente.',
        'Comparar gráficas en vivo de sensor O2 delantero (B1S1) vs trasero (B1S2) con motor caliente a 2000 RPM; revisar si hay pérdida de potencia o ruido de cerámica suelta/cascabeleo en el escape.',
      ],
      sePuedeLimpiar: [
        'Limpiar conectores eléctricos de sensores O2 B1S1 y B1S2; sellar cualquier fuga de escape antes de evaluar reemplazo.',
      ],
      reemplazarSiPersiste: [
        'Empaque/junta de escape con fuga o sensor O2 trasero (B1S2) si su señal es errática o lenta.',
        'Convertidor catalítico del Banco 1 únicamente después de confirmar que el escape está sellado, no hay misfire/mezcla fuera de rango y B1S2 oscila en espejo con B1S1.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Normalmente permite circular hacia diagnóstico, salvo que sientas pérdida fuerte de potencia o sonido de obstrucción en el escape (catalizador tapado).',
    },
  },
  P0430: {
    code: 'P0430',
    titulo: 'Eficiencia del sistema catalizador por debajo del umbral (Banco 2)',
    explicacionClara:
      'El convertidor catalítico del Banco 2 reporta baja capacidad de almacenamiento de oxígeno. Antes de invertir en un catalizador costoso, deben descartarse fugas de escape, sensores O2 del Banco 2 y fallas previas de encendido o mezcla.',
    sintomasComunes: [
      'Check Engine encendido y fallo en verificación de emisiones',
      'Posible olor a azufre o caída de potencia si el catalizador se restringe',
    ],
    zonaPrincipal: 'escape_o2',
    zonasSecundarias: ['combustible', 'encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Inspeccionar fugas de escape en el múltiple y bridas del Banco 2 antes del sensor trasero (B2S2).',
        'Revisar que no existan códigos de misfire (P030x) ni mezcla (P0174/P0175) sin resolver.',
        'Evaluar gráficas en vivo de sensores O2 B2S1 y B2S2 a temperatura de operación.',
      ],
      sePuedeLimpiar: [
        'Limpiar conectores de los sensores O2 del Banco 2 y corregir fugas de escape o mantenimiento básico pendiente.',
      ],
      reemplazarSiPersiste: [
        'Junta de escape con fuga o sensor de oxígeno B2S2 defectuoso.',
        'Convertidor catalítico del Banco 2 solo como último paso tras descartar causas externas.',
      ],
      urgencia: 'amarillo',
      consejoConduccion:
        'Permite circular con normalidad hacia revisión salvo que haya pérdida severa de potencia o ruido de monolito suelto.',
    },
  },

  // ============================================================================
  // CARGA ELÉCTRICA Y COMUNICACIÓN DE CONTROL (P0562, P0563, U0100)
  // ============================================================================
  P0562: {
    code: 'P0562',
    titulo: 'Voltaje bajo del sistema eléctrico',
    explicacionClara:
      'La computadora del motor detectó un voltaje de alimentación inferior al requerido para operar sensores, inyectores y módulos electrónicos de forma confiable.',
    sintomasComunes: [
      'Arranque lento o dificultad para encender',
      'Luces del tablero tenues o múltiples testigos encendidos simultáneamente',
      'Fallas electrónicas intermitentes o pérdida de comunicación entre módulos',
    ],
    zonaPrincipal: 'electrico',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Medir voltaje en bornes de batería apagado (~12.4–12.7V) y encendido en ralentí (debe subir a 13.5–14.6V).',
        'Inspeccionar tensión, grietas o rechinido de la banda del alternador y revisar cables principales de tierra.',
      ],
      sePuedeLimpiar: [
        'Limpiar sulfatación y apretar terminales/bornes de batería y puntos de tierra al chasis y bloque motor.',
      ],
      reemplazarSiPersiste: [
        'Batería si no retiene carga bajo prueba de esfuerzo.',
        'Alternador o regulador de voltaje si con el motor encendido el voltaje permanece por debajo de 13.3V.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Riesgo de que el vehículo se apague en marcha o no vuelva a encender. Apaga accesorios no esenciales y acude directo a revisión.',
    },
  },
  P0563: {
    code: 'P0563',
    titulo: 'Voltaje alto del sistema eléctrico (sobrecarga)',
    explicacionClara:
      'El sistema de carga está entregando un voltaje excesivo (> 15.1–15.5 V), generalmente por falla del regulador de voltaje del alternador o cable de referencia/tierra deficiente.',
    sintomasComunes: [
      'Luces del tablero o faros excesivamente brillantes o parpadeantes',
      'Olor a ácido/huevo podrido proveniente de la batería sobrecalentada',
      'Testigos múltiples o apagado de módulos electrónicos por protección',
    ],
    zonaPrincipal: 'electrico',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Medir inmediatamente voltaje en batería con motor encendido (si supera 15.2 V apagar el motor para proteger la ECU y módulos).',
        'Inspeccionar cable de sensado de voltaje del alternador y tierras principales al chasis/motor.',
      ],
      sePuedeLimpiar: [
        'Limpiar bornes de batería, conectores del alternador y puntos de masa (una mala tierra puede hacer que el regulador eleve el voltaje).',
      ],
      reemplazarSiPersiste: [
        'Regulador de voltaje o alternador completo.',
        'Revisar estado de la batería si sufrió sobrecalentamiento por sobrecarga.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Urgencia ALTA: la sobrecarga puede quemar módulos electrónicos costosos o dañar la batería. No conduzcas si el voltaje supera 15.5V.',
    },
  },
  U0100: {
    code: 'U0100',
    titulo: 'Pérdida de comunicación con el módulo de control del motor (ECM/PCM "A")',
    explicacionClara:
      'Uno o más módulos del vehículo dejaron de recibir mensajes CAN de la computadora del motor (ECM/PCM). Con mucha frecuencia se origina por batería baja, malas tierras, fusibles sulfatados o fallo en la red CAN, NO necesariamente por una ECU dañada.',
    sintomasComunes: [
      'El vehículo no arranca o se apaga repentinamente',
      'Múltiples testigos en el tablero (ABS, transmisión, tracción, Check Engine)',
      'Pérdida de lectura de velocímetro o cambios erráticos',
    ],
    zonaPrincipal: 'electrico',
    zonasSecundarias: ['encendido'],
    planDeAccion: {
      inspeccionarPrimero: [
        'Verificar primero voltaje de batería (un voltaje < 12.2V o caídas al dar marcha generan falsos códigos U0100).',
        'Revisar fusibles y relevador principal de la ECM/PCM en la caja de fusibles del cofre.',
        'Inspeccionar conectores de la ECU y resistencia del bus CAN (normal ~60 Ohms entre pines 6 y 14 del puerto OBD-II con batería desconectada).',
      ],
      sePuedeLimpiar: [
        'Limpiar bornes de batería, puntos de tierra de la ECM/chasis y pines del relevador/conector principal con limpiador dieléctrico (con batería desconectada).',
      ],
      reemplazarSiPersiste: [
        'Batería débil, relevador principal ECM o tramo de cableado CAN dañado/corroído.',
        'Diagnóstico especializado de módulo ECM/PCM únicamente tras confirmar alimentación, tierras y continuidad CAN correctas.',
      ],
      urgencia: 'rojo',
      consejoConduccion:
        'Urgencia ALTA: riesgo de apagado súbito o de que el vehículo no vuelva a encender. Evita circular hasta revisar alimentación y conexiones.',
    },
  },
};
