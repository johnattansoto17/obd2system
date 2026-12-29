import { VEHICLE_ZONE_LABELS } from '../types/obd';
import type {
  DtcRecord,
  LiveTelemetrySnapshot,
  UrgencyLevel,
  VehicleZone,
} from '../types/obd';
import { DTC_KNOWLEDGE_BASE } from './knowledgeBase';
import type {
  DtcKnowledgeEntry,
  RecommendedActionPlan,
} from './knowledgeBase';

export interface DiagnosticInput {
  vin?: string | null;
  activeDtcs: readonly DtcRecord[];
  pendingDtcs: readonly DtcRecord[];
  telemetry: LiveTelemetrySnapshot;
}

export interface DiagnosticFinding {
  id: string;
  tipo: 'correlacionado' | 'codigo_individual' | 'anomalia_en_vivo' | 'sistema_sano';
  titulo: string;
  explicacionClara: string;
  confianzaPct: number;
  codigosRelacionados: readonly string[];
  evidenciaEnVivo: readonly string[];
  zonaPrincipal: VehicleZone;
  zonasSecundarias: readonly VehicleZone[];
  planDeAccion: RecommendedActionPlan;
}

export interface VehicleZoneDiagnosticStatus {
  zone: VehicleZone;
  label: string;
  status: UrgencyLevel;
  findingIds: readonly string[];
  summary: string;
}

export interface DiagnosticReport {
  generatedAt: number;
  vin: string | null;
  overallUrgency: UrgencyLevel;
  healthScore: number;
  resumenEjecutivo: string;
  activeDtcs: readonly DtcRecord[];
  pendingDtcs: readonly DtcRecord[];
  findings: readonly DiagnosticFinding[];
  vehicleZoneMap: Record<VehicleZone, VehicleZoneDiagnosticStatus>;
  telemetrySnapshot: LiveTelemetrySnapshot;
  rawCounts: {
    activeDtcs: number;
    pendingDtcs: number;
  };
}

interface CorrelationRuleDefinition {
  id: string;
  evaluate: (ctx: RuleEvaluationContext) => DiagnosticFinding | null;
}

interface RuleEvaluationContext {
  allCodes: ReadonlySet<string>;
  activeCodes: ReadonlySet<string>;
  pendingCodes: ReadonlySet<string>;
  telemetry: LiveTelemetrySnapshot;
  totalFuelTrimPct: number | null;
}

const ALL_VEHICLE_ZONES: readonly VehicleZone[] = [
  'admision',
  'encendido',
  'distribucion_vvt',
  'combustible',
  'escape_o2',
  'enfriamiento',
  'electrico',
];

const URGENCY_WEIGHT: Record<UrgencyLevel, number> = {
  verde: 0,
  amarillo: 1,
  rojo: 2,
};

/**
 * Motor de Diagnóstico Inteligente (`DiagnosticRuleEngine`).
 *
 * A diferencia de lectores OBD-II convencionales que listan códigos aislados,
 * este motor:
 * 1. Correlaciona múltiples códigos DTC + lecturas de sensores en vivo.
 * 2. Traduce cada hallazgo a español claro y accionable.
 * 3. Genera un plan de acción estructurado en 4 niveles:
 *    (1) Inspeccionar primero, (2) Qué se puede limpiar,
 *    (3) Qué pieza reemplazar si persiste y (4) Nivel de urgencia.
 * 4. Mapea el estado de salud hacia las 7 zonas visuales del vehículo.
 */
export class DiagnosticRuleEngine {
  private readonly customKnowledge: Record<string, DtcKnowledgeEntry>;
  private readonly correlationRules: readonly CorrelationRuleDefinition[];

  constructor(options?: { extraKnowledge?: Record<string, DtcKnowledgeEntry> }) {
    this.customKnowledge = {
      ...DTC_KNOWLEDGE_BASE,
      ...(options?.extraKnowledge ?? {}),
    };
    this.correlationRules = buildCoreCorrelationRules();
  }

  /**
   * Ejecuta el análisis completo sobre los DTCs leídos y la telemetría en vivo.
   */
  public analyze(input: DiagnosticInput): DiagnosticReport {
    const activeCodes = new Set(input.activeDtcs.map((d) => d.code.toUpperCase()));
    const pendingCodes = new Set(input.pendingDtcs.map((d) => d.code.toUpperCase()));
    const allCodes = new Set<string>([...activeCodes, ...pendingCodes]);

    const { shortTermFuelTrimPct: stft, longTermFuelTrimPct: ltft } = input.telemetry;
    const totalFuelTrimPct =
      stft !== null && ltft !== null
        ? roundTo(stft + ltft, 1)
        : ltft ?? stft ?? null;

    const ctx: RuleEvaluationContext = {
      allCodes,
      activeCodes,
      pendingCodes,
      telemetry: input.telemetry,
      totalFuelTrimPct,
    };

    const findings: DiagnosticFinding[] = [];
    const explainedCodes = new Set<string>();

    // Paso 1: Evaluar reglas de correlación multi-código + sensores en vivo
    for (const rule of this.correlationRules) {
      const finding = rule.evaluate(ctx);
      if (finding) {
        findings.push(finding);
        for (const code of finding.codigosRelacionados) {
          explainedCodes.add(code.toUpperCase());
        }
      }
    }

    // Paso 2: Traducir códigos individuales que no fueron absorbidos por una correlación
    const orderedDtcs = [...input.activeDtcs, ...input.pendingDtcs];
    const processedIndividual = new Set<string>();

    for (const dtc of orderedDtcs) {
      const code = dtc.code.toUpperCase();
      if (explainedCodes.has(code) || processedIndividual.has(code)) {
        continue;
      }
      processedIndividual.add(code);

      const entry = this.lookupDtcKnowledge(code);
      const isPendingOnly = !activeCodes.has(code) && pendingCodes.has(code);

      findings.push({
        id: `dtc-${code.toLowerCase()}`,
        tipo: 'codigo_individual',
        titulo: isPendingOnly ? `${code} (Pendiente): ${entry.titulo}` : `${code}: ${entry.titulo}`,
        explicacionClara: entry.explicacionClara,
        confianzaPct: isPendingOnly ? 72 : 84,
        codigosRelacionados: [code],
        evidenciaEnVivo: buildContextEvidenceForZone(entry.zonaPrincipal, input.telemetry, totalFuelTrimPct),
        zonaPrincipal: entry.zonaPrincipal,
        zonasSecundarias: entry.zonasSecundarias,
        planDeAccion: entry.planDeAccion,
      });
    }

    // Paso 3: Si no hay fallas ni anomalías en vivo, emitir diagnóstico de motor sano
    if (findings.length === 0) {
      findings.push(buildHealthyVehicleFinding(input.telemetry, totalFuelTrimPct));
    }

    // Ordena hallazgos por mayor urgencia y luego por confianza
    findings.sort((a, b) => {
      const urgencyDiff =
        URGENCY_WEIGHT[b.planDeAccion.urgencia] - URGENCY_WEIGHT[a.planDeAccion.urgencia];
      if (urgencyDiff !== 0) return urgencyDiff;
      return b.confianzaPct - a.confianzaPct;
    });

    const overallUrgency = computeOverallUrgency(findings);
    const vehicleZoneMap = buildVehicleZoneMap(findings);
    const healthScore = computeHealthScore(findings, input.activeDtcs.length, input.pendingDtcs.length);
    const resumenEjecutivo = buildExecutiveSummary(overallUrgency, findings);

    return {
      generatedAt: Date.now(),
      vin: input.vin ?? null,
      overallUrgency,
      healthScore,
      resumenEjecutivo,
      activeDtcs: [...input.activeDtcs],
      pendingDtcs: [...input.pendingDtcs],
      findings,
      vehicleZoneMap,
      telemetrySnapshot: input.telemetry,
      rawCounts: {
        activeDtcs: input.activeDtcs.length,
        pendingDtcs: input.pendingDtcs.length,
      },
    };
  }

  /**
   * Consulta un código en la base de conocimiento o genera una guía estructurada
   * inteligente por familia SAE J2012 cuando el código es poco común o específico de fabricante.
   */
  public lookupDtcKnowledge(code: string): DtcKnowledgeEntry {
    const normalized = code.trim().toUpperCase();
    const known = this.customKnowledge[normalized];
    if (known) {
      return known;
    }
    return buildFallbackDtcKnowledge(normalized);
  }
}

// ============================================================================
// REGLAS DE CORRELACIÓN INTELIGENTE (DTCs + TELEMETRÍA EN VIVO)
// ============================================================================

function buildCoreCorrelationRules(): CorrelationRuleDefinition[] {
  return [
    // 1. Mezcla pobre + Fuel Trim elevado + MAF anormalmente bajo (Escenario B)
    {
      id: 'corr-lean-maf-dirty',
      evaluate: ({ allCodes, telemetry, totalFuelTrimPct }) => {
        const hasLeanCode = allCodes.has('P0171') || allCodes.has('P0174');
        if (!hasLeanCode) return null;

        const hasHighFuelTrim =
          (totalFuelTrimPct !== null && totalFuelTrimPct >= 15) ||
          (telemetry.longTermFuelTrimPct !== null && telemetry.longTermFuelTrimPct >= 12);

        const isIdleOrLowSpeed =
          (telemetry.rpm === null || telemetry.rpm < 1200) &&
          (telemetry.speedKmh === null || telemetry.speedKmh < 10);

        const hasLowMaf =
          telemetry.mafGramsPerSec !== null && isIdleOrLowSpeed && telemetry.mafGramsPerSec < 2.1;

        if (!hasHighFuelTrim || !hasLowMaf) {
          return null;
        }

        const matchedCodes = ['P0171', 'P0174', 'P0101'].filter((c) => allCodes.has(c));
        const evidence: string[] = [
          `Códigos detectados: ${matchedCodes.join(', ')}`,
          `MAF en ralentí muy bajo: ${telemetry.mafGramsPerSec?.toFixed(2)} g/s (rango típico 2.2–4.5 g/s)`,
        ];
        if (telemetry.shortTermFuelTrimPct !== null) {
          evidence.push(`STFT en vivo: ${formatSignedPct(telemetry.shortTermFuelTrimPct)}`);
        }
        if (telemetry.longTermFuelTrimPct !== null) {
          evidence.push(`LTFT acumulado: ${formatSignedPct(telemetry.longTermFuelTrimPct)}`);
        }
        if (totalFuelTrimPct !== null) {
          evidence.push(`Compensación total de mezcla: ${formatSignedPct(totalFuelTrimPct)} (normal ±10%)`);
        }

        return {
          id: 'corr-lean-maf-dirty',
          tipo: 'correlacionado',
          titulo: 'Mezcla pobre confirmada: Sensor MAF sucio o fuga de aire en admisión',
          explicacionClara:
            'Al cruzar el código de mezcla pobre con los datos en vivo se observa que el sensor MAF reporta menos aire del real mientras la ECU agrega demasiado combustible (+Fuel Trim) para compensar. Este patrón apunta directamente a suciedad en el filamento del sensor MAF o a aire sin medir entrando después del sensor por una manguera agrietada.',
          confianzaPct: 93,
          codigosRelacionados: matchedCodes,
          evidenciaEnVivo: evidence,
          zonaPrincipal: 'admision',
          zonasSecundarias: ['combustible'],
          planDeAccion: {
            inspeccionarPrimero: [
              'Inspeccionar el ducto flexible de admisión entre el sensor MAF y el cuerpo de aceleración buscando grietas en los pliegues o abrazaderas sueltas.',
              'Revisar mangueras de vacío y manguera de la válvula PCV escuchando posibles silbidos de succión.',
              'Confirmar que el filtro de aire esté seco, limpio y bien sellado en su carcasa.',
            ],
            sePuedeLimpiar: [
              'Limpiar el sensor MAF únicamente con limpiador dieléctrico específico para MAF (no tocar el filamento ni usar limpiador de carburador).',
              'Limpiar el cuerpo de aceleración si presenta acumulación de carbón y rociar limpiador de contactos en el conector del MAF.',
            ],
            reemplazarSiPersiste: [
              'Manguera de admisión o vacío fisurada (si se detecta fuga visual o con prueba de humo).',
              'Sensor MAF OEM/equivalente de calidad si tras la limpieza continúa leyendo debajo de 2.0 g/s en ralentí.',
              'Si al corregir el MAF los Fuel Trim siguen altos, verificar presión de bomba de combustible.',
            ],
            urgencia: 'amarillo',
            consejoConduccion:
              'Urgencia media (Amarillo). Puedes conducir con calma al taller o a casa, pero evita viajes largos o exigir máxima potencia para proteger válvulas y catalizador.',
          },
        };
      },
    },

    // 2. Falla de encendido (Cilindro 1–8 / Múltiple) + Desfase de árbol de levas VVT (Escenario C)
    {
      id: 'corr-misfire-vvt-sync',
      evaluate: ({ allCodes, telemetry }) => {
        const misfireCodes = [
          'P0301',
          'P0302',
          'P0303',
          'P0304',
          'P0305',
          'P0306',
          'P0307',
          'P0308',
          'P0300',
        ].filter((c) => allCodes.has(c));
        const vvtCodes = ['P0015', 'P0014', 'P0012', 'P0011'].filter((c) => allCodes.has(c));

        if (misfireCodes.length === 0 || vvtCodes.length === 0) {
          return null;
        }

        const matchedCodes = [...misfireCodes, ...vvtCodes];
        const hasCyl1 = allCodes.has('P0301');
        const hasExhaustRetarded = allCodes.has('P0015');
        const hasRoughIdle =
          (telemetry.rpmInstability !== null &&
            telemetry.rpmInstability !== undefined &&
            telemetry.rpmInstability >= 45) ||
          (telemetry.rpm !== null && telemetry.rpm < 680);

        const evidence: string[] = [
          `Correlación activa: ${matchedCodes.join(' + ')}`,
        ];
        if (telemetry.rpm !== null) {
          evidence.push(
            `RPM en ralentí: ${telemetry.rpm} rpm${hasRoughIdle ? ' (ralentí inestable / vibración)' : ''}`
          );
        }
        if (telemetry.rpmInstability && telemetry.rpmInstability >= 45) {
          evidence.push(`Oscilación de RPM detectada: ±${Math.round(telemetry.rpmInstability / 2)} rpm`);
        }
        if (telemetry.shortTermFuelTrimPct !== null && Math.abs(telemetry.shortTermFuelTrimPct) >= 5) {
          evidence.push(
            `STFT alterado (${formatSignedPct(telemetry.shortTermFuelTrimPct)}) por oxígeno sin quemar del misfire`
          );
        }

        const titleDetail =
          hasCyl1 && hasExhaustRetarded
            ? 'Falla de encendido en Cilindro 1 asociada a desfase del actuador VVT de escape'
            : 'Falla de encendido correlacionada con desfase de sincronización VVT';

        return {
          id: 'corr-misfire-vvt-sync',
          tipo: 'correlacionado',
          titulo: titleDetail,
          explicacionClara:
            'Los códigos de falla de encendido y de sincronización del árbol de levas están estrechamente relacionados: cuando el actuador VVT (solenoide OCV) se atasca por lodos o baja presión de aceite, las válvulas quedan fuera de tiempo en ralentí y provocan pérdida de combustión en el cilindro más sensible (Cilindro 1). También debe hacerse prueba cruzada de la bobina del Cilindro 1 para descartar una bobina debilitada en paralelo.',
          confianzaPct: hasRoughIdle ? 95 : 88,
          codigosRelacionados: matchedCodes,
          evidenciaEnVivo: evidence,
          zonaPrincipal: 'distribucion_vvt',
          zonasSecundarias: ['encendido', 'escape_o2'],
          planDeAccion: {
            inspeccionarPrimero: [
              'Medir de inmediato el nivel, color y viscosidad del aceite de motor (el sistema VVT depende 100% de la presión y limpieza del aceite).',
              'Inspeccionar el conector y medir resistencia del solenoide actuador VVT (OCV) de escape.',
              'Revisar la bujía del cilindro 1 e intercambiar la bobina del cilindro 1 al cilindro 2 para confirmar si la falla migra (P0302) o permanece en el cilindro 1.',
            ],
            sePuedeLimpiar: [
              'Desmontar y limpiar el solenoide actuador VVT (OCV) junto con su cedazo/malla filtrante de aceite para eliminar barniz o sedimentos.',
              'Limpiar conectores eléctricos del actuador VVT y de la bobina del cilindro 1 con limpiador de contactos.',
              'Efectuar cambio de aceite y filtro con la viscosidad OEM recomendada si el aceite está degradado.',
            ],
            reemplazarSiPersiste: [
              'Solenoide actuador VVT (OCV) de escape si continúa trabándose tras la limpieza.',
              'Bobina de encendido del cilindro 1 y juego de bujías si la prueba cruzada confirma falla de chispa.',
              'Si el desfase VVT persiste con aceite y solenoide nuevos, diagnosticar engrane variador VVT (phaser) o estiramiento de cadena de distribución.',
            ],
            urgencia: 'rojo',
            consejoConduccion:
              'Urgencia ALTA (Rojo). Limita el uso del vehículo al mínimo: la falla de encendido activa puede dañar el catalizador por combustible sin quemar y el desfase VVT acelera el desgaste mecánico.',
          },
        };
      },
    },

    // 3. Mezcla pobre con Fuel Trim alto pero MAF en rango normal -> Fuga de vacío o combustible
    {
      id: 'corr-lean-vacuum-or-fuel',
      evaluate: ({ allCodes, telemetry, totalFuelTrimPct }) => {
        const hasLeanCode = allCodes.has('P0171') || allCodes.has('P0174');
        if (!hasLeanCode) return null;

        const hasHighFuelTrim =
          (totalFuelTrimPct !== null && totalFuelTrimPct >= 15) ||
          (telemetry.longTermFuelTrimPct !== null && telemetry.longTermFuelTrimPct >= 12);

        const mafLooksNormalOrAbsent =
          telemetry.mafGramsPerSec === null || telemetry.mafGramsPerSec >= 2.1;

        if (!hasHighFuelTrim || !mafLooksNormalOrAbsent) {
          return null;
        }

        const matchedCodes = ['P0171', 'P0174'].filter((c) => allCodes.has(c));
        return {
          id: 'corr-lean-vacuum-or-fuel',
          tipo: 'correlacionado',
          titulo: 'Mezcla pobre con MAF estable: Probable fuga de vacío o baja presión de combustible',
          explicacionClara:
            'La ECU está compensando una mezcla pobre con Fuel Trim elevado, pero la lectura del sensor MAF no está caída. Esto reduce la probabilidad de MAF sucio y apunta hacia una fuga de vacío en el múltiple/PCV o falta de presión en el sistema de combustible.',
          confianzaPct: 86,
          codigosRelacionados: matchedCodes,
          evidenciaEnVivo: [
            `Códigos: ${matchedCodes.join(', ')}`,
            `Compensación Fuel Trim total: ${formatSignedPct(totalFuelTrimPct ?? 0)}`,
            ...(telemetry.mafGramsPerSec !== null
              ? [`MAF en rango aceptable: ${telemetry.mafGramsPerSec.toFixed(2)} g/s`]
              : []),
          ],
          zonaPrincipal: 'combustible',
          zonasSecundarias: ['admision'],
          planDeAccion: {
            inspeccionarPrimero: [
              'Hacer prueba de vacío / humo en múltiple de admisión, válvula PCV y manguera del servofreno.',
              'Medir presión en el riel de combustible con manómetro bajo carga.',
            ],
            sePuedeLimpiar: [
              'Limpiar conectores de sensor O2 delantero e inyectores si hay desbalance.',
            ],
            reemplazarSiPersiste: [
              'Válvula PCV, empaques de admisión con fuga, filtro de gasolina obstruido o bomba de combustible.',
            ],
            urgencia: 'amarillo',
            consejoConduccion:
              'Conduce con moderación y agenda revisión pronto para evitar desgaste prematuro del catalizador.',
          },
        };
      },
    },

    // 4. Mezcla rica (P0172 / P0175 o Fuel Trim total muy negativo <= -15%)
    {
      id: 'corr-rich-mixture',
      evaluate: ({ allCodes, telemetry, totalFuelTrimPct }) => {
        const richCodes = ['P0172', 'P0175'].filter((c) => allCodes.has(c));
        const hasNegativeTrim =
          (totalFuelTrimPct !== null && totalFuelTrimPct <= -15) ||
          (telemetry.longTermFuelTrimPct !== null && telemetry.longTermFuelTrimPct <= -12);

        if (richCodes.length === 0 && !hasNegativeTrim) {
          return null;
        }

        const isIdleOrLowSpeed =
          (telemetry.rpm === null || telemetry.rpm < 1200) &&
          (telemetry.speedKmh === null || telemetry.speedKmh < 10);
        const hasHighMafAtIdle =
          telemetry.mafGramsPerSec !== null && isIdleOrLowSpeed && telemetry.mafGramsPerSec >= 4.8;

        const relatedMafCodes = hasHighMafAtIdle
          ? ['P0101', 'P0103'].filter((c) => allCodes.has(c))
          : [];
        const matchedCodes = [...richCodes, ...relatedMafCodes];

        const evidence: string[] = [];
        if (matchedCodes.length > 0) {
          evidence.push(`Códigos detectados: ${matchedCodes.join(', ')}`);
        } else {
          evidence.push('Detección temprana en vivo (sin DTC de mezcla rica aún almacenado)');
        }
        if (telemetry.shortTermFuelTrimPct !== null) {
          evidence.push(`STFT en vivo: ${formatSignedPct(telemetry.shortTermFuelTrimPct)}`);
        }
        if (telemetry.longTermFuelTrimPct !== null) {
          evidence.push(`LTFT acumulado: ${formatSignedPct(telemetry.longTermFuelTrimPct)}`);
        }
        if (totalFuelTrimPct !== null) {
          evidence.push(
            `Fuel Trim total muy negativo: ${formatSignedPct(totalFuelTrimPct)} (ECU recortando exceso de gasolina)`
          );
        }
        if (hasHighMafAtIdle && telemetry.mafGramsPerSec !== null) {
          evidence.push(
            `MAF anormalmente alto en ralentí: ${telemetry.mafGramsPerSec.toFixed(2)} g/s (esperado 2.2–4.5 g/s)`
          );
        }

        const severeRich = totalFuelTrimPct !== null && totalFuelTrimPct <= -25;
        const titulo = hasHighMafAtIdle
          ? 'Mezcla rica correlacionada con lectura alta de MAF (sensor contaminado o exceso de inyección)'
          : richCodes.length > 0
            ? 'Mezcla demasiado rica confirmada (exceso de combustible o restricción de aire)'
            : 'Alerta en vivo: Mezcla rica severa detectada por Fuel Trim negativo';

        return {
          id: 'corr-rich-mixture',
          tipo: matchedCodes.length > 0 ? 'correlacionado' : 'anomalia_en_vivo',
          titulo,
          explicacionClara: hasHighMafAtIdle
            ? 'La ECU está recortando drásticamente la gasolina (Fuel Trim negativo) porque el sensor MAF reporta más aire del real en ralentí o existe exceso de presión/goteo en inyectores. Revisar y limpiar primero el filtro de aire y el MAF evita cambiar inyectores innecesariamente.'
            : 'El motor recibe exceso de gasolina o falta de aire (filtro obstruido, válvula EVAP trabada abierta, regulador con presión excesiva o inyector goteando). Operar así genera humo negro, alto consumo y sobrecalentamiento del catalizador.',
          confianzaPct: richCodes.length > 0 && hasNegativeTrim ? 93 : 85,
          codigosRelacionados: matchedCodes,
          evidenciaEnVivo: evidence,
          zonaPrincipal: 'combustible',
          zonasSecundarias: ['admision', 'escape_o2'],
          planDeAccion: {
            inspeccionarPrimero: [
              'Revisar primero el filtro de aire (descartar obstrucción) y verificar que la válvula de purga EVAP no quede abierta succionando vapores en ralentí.',
              'Medir presión en el riel de combustible y comprobar si hay humo negro por el escape, olor a gasolina cruda o aceite diluido con combustible.',
              'Confirmar que el sensor de temperatura (ECT) no reporte motor frío permanentemente y verificar lectura de MAF en ralentí.',
            ],
            sePuedeLimpiar: [
              'Limpiar el sensor MAF exclusivamente con spray dieléctrico específico para MAF y limpiar cuerpo de aceleración.',
              'Limpiar conectores de MAF, sensores de oxígeno e inyectores; evaluar limpieza ultrasónica y prueba de estanqueidad de inyectores antes de reemplazarlos.',
            ],
            reemplazarSiPersiste: [
              'Filtro de aire saturado o válvula de purga EVAP defectuosa.',
              'Regulador de presión de combustible o inyector con fuga/goteo confirmado.',
              'Sensor MAF o sensor de oxígeno delantero (B1S1/B2S1) únicamente tras confirmar falla con pruebas en vivo.',
            ],
            urgencia: severeRich ? 'rojo' : 'amarillo',
            consejoConduccion: severeRich
              ? 'Urgencia ALTA: el exceso fuerte de gasolina puede lavar lubricación de cilindros y dañar el catalizador. Evita circular hasta corregir la mezcla.'
              : 'Atender pronto. Si notas humo negro denso, olor fuerte a gasolina o pérdida de potencia, limita los trayectos al mínimo.',
          },
        };
      },
    },

    // 5. Falla de encendido en múltiples cilindros / sincronización (P0300 + P0301–P0308) sin códigos VVT
    {
      id: 'corr-multi-cylinder-misfire',
      evaluate: ({ allCodes, telemetry, totalFuelTrimPct }) => {
        const hasVvtCodes = ['P0011', 'P0012', 'P0014', 'P0015'].some((c) => allCodes.has(c));
        if (hasVvtCodes) {
          // Delega la correlación combinada misfire + VVT a corr-misfire-vvt-sync
          return null;
        }

        const specificCylinders = [
          'P0301',
          'P0302',
          'P0303',
          'P0304',
          'P0305',
          'P0306',
          'P0307',
          'P0308',
        ].filter((c) => allCodes.has(c));
        const hasP0300 = allCodes.has('P0300');
        const syncSensorCodes = ['P0340', 'P0335'].filter((c) => allCodes.has(c));

        const qualifiesMultiCylinder =
          (hasP0300 && specificCylinders.length >= 1) ||
          specificCylinders.length >= 2 ||
          ((hasP0300 || specificCylinders.length >= 1) && syncSensorCodes.length >= 1);

        if (!qualifiesMultiCylinder) {
          return null;
        }

        const matchedCodes = [
          ...(hasP0300 ? ['P0300'] : []),
          ...specificCylinders,
          ...syncSensorCodes,
        ];
        const cylinderNumbers = specificCylinders.map((c) => c.slice(4));
        const cylinderLabel =
          cylinderNumbers.length > 0
            ? `Cilindros ${cylinderNumbers.join(', ')}`
            : 'Múltiples cilindros';

        const evidence: string[] = [`Códigos correlacionados: ${matchedCodes.join(' + ')}`];
        if (cylinderNumbers.length > 0) {
          evidence.push(`Cilindros específicos afectados: ${cylinderLabel}`);
        }
        if (syncSensorCodes.length > 0) {
          evidence.push(
            `Sensor de sincronización involucrado: ${syncSensorCodes.join(', ')} (CMP/CKP)`
          );
        }
        if (telemetry.rpm !== null) {
          evidence.push(`RPM en vivo: ${telemetry.rpm} rpm`);
        }
        if (telemetry.rpmInstability && telemetry.rpmInstability >= 45) {
          evidence.push(
            `Ralentí inestable / vibración detectada (±${Math.round(telemetry.rpmInstability / 2)} rpm)`
          );
        }
        if (totalFuelTrimPct !== null && Math.abs(totalFuelTrimPct) >= 12) {
          evidence.push(`Desbalance de combustible acompañante: Fuel Trim ${formatSignedPct(totalFuelTrimPct)}`);
        }

        const hasSyncFault = syncSensorCodes.length > 0;
        const swapHint =
          cylinderNumbers.length > 0
            ? `Intercambiar las bobinas y revisar bujías de ${cylinderLabel} hacia cilindros sanos para confirmar si la falla migra o es un problema común de combustible/sincronización.`
            : 'Inspeccionar juego de bujías y realizar prueba cruzada de bobinas para identificar componentes débiles.';

        return {
          id: 'corr-multi-cylinder-misfire',
          tipo: 'correlacionado',
          titulo: hasSyncFault
            ? `Falla de encendido en ${cylinderLabel} ligada a señal de sincronización (${syncSensorCodes.join('/')})`
            : `Falla de encendido en múltiples cilindros (${cylinderLabel})`,
          explicacionClara: hasSyncFault
            ? 'Las fallas de encendido coinciden con un error en el sensor de cigüeñal (CKP) o árbol de levas (CMP). Sin una referencia estable de sincronización, la ECU no dispara chispa e inyección a tiempo en varios cilindros.'
            : `Varios cilindros (${cylinderLabel}) presentan pérdida de combustión simultánea. Además de revisar bujías y bobinas con prueba cruzada, conviene verificar causas compartidas como baja presión de combustible, fugas de vacío en admisión o suministro eléctrico de bobinas.`,
          confianzaPct: hasSyncFault ? 94 : 91,
          codigosRelacionados: matchedCodes,
          evidenciaEnVivo: evidence,
          zonaPrincipal: hasSyncFault ? 'distribucion_vvt' : 'encendido',
          zonasSecundarias: hasSyncFault
            ? ['encendido', 'combustible', 'escape_o2']
            : ['combustible', 'distribucion_vvt', 'escape_o2'],
          planDeAccion: {
            inspeccionarPrimero: [
              swapHint,
              'Medir presión en riel de combustible y revisar fugas grandes de vacío en admisión (una bomba débil o fuga compartida provoca misfire en múltiples cilindros).',
              ...(hasSyncFault
                ? [
                    'Inspeccionar cableado, alimentación y señal de los sensores CMP/CKP y verificar sincronización mecánica de distribución.',
                  ]
                : [
                    'Verificar alimentación de 12V y tierra común del arnés de bobinas e inyectores; atender si hay vibración fuerte o cascabeleo.',
                  ]),
            ],
            sePuedeLimpiar: [
              'Limpiar conectores eléctricos de bobinas, inyectores y sensores CMP/CKP con limpiador dieléctrico; secar aceite en pozos de bujías.',
              'Limpiar cuerpo de aceleración y sensor MAF (con spray específico) si también hay desviación de mezcla.',
            ],
            reemplazarSiPersiste: [
              'Juego completo de bujías y únicamente las bobinas donde la falla migró en la prueba cruzada.',
              ...(hasSyncFault
                ? ['Sensor CKP/CMP OEM tras comprobar que el cableado está intacto.']
                : ['Bomba/filtro de combustible o inyectores defectuosos si la presión de riel cae bajo carga.']),
            ],
            urgencia: 'rojo',
            consejoConduccion:
              'Urgencia ALTA (Rojo). Si notas vibración intensa, pérdida de potencia, cascabeleo o Check Engine parpadeando, detén la conducción para evitar destruir el catalizador.',
          },
        };
      },
    },

    // 6. Eficiencia de catalizador (P0420 / P0430) con advertencia previa a reemplazo costoso
    {
      id: 'corr-catalyst-efficiency',
      evaluate: ({ allCodes, telemetry, totalFuelTrimPct }) => {
        const catCodes = ['P0420', 'P0430'].filter((c) => allCodes.has(c));
        if (catCodes.length === 0) return null;

        const upstreamMisfires = [
          'P0300',
          'P0301',
          'P0302',
          'P0303',
          'P0304',
          'P0305',
          'P0306',
          'P0307',
          'P0308',
        ].filter((c) => allCodes.has(c));
        const upstreamMixture = ['P0171', 'P0172', 'P0174', 'P0175'].filter((c) => allCodes.has(c));
        const upstreamO2 = Array.from(allCodes).filter((c) => /^P01[3-6][0-9]$/.test(c));
        const hasTrimDrift = totalFuelTrimPct !== null && Math.abs(totalFuelTrimPct) >= 12;

        const blockingCauses = [...upstreamMisfires, ...upstreamMixture, ...upstreamO2];
        const hasUpstreamIssue = blockingCauses.length > 0 || hasTrimDrift;

        const evidence: string[] = [`Código de catalizador detectado: ${catCodes.join(', ')}`];
        if (blockingCauses.length > 0) {
          evidence.push(
            `ATENCIÓN — Fallas previas activas/pendientes que afectan al catalizador: ${blockingCauses.join(', ')}`
          );
        }
        if (hasTrimDrift && totalFuelTrimPct !== null) {
          evidence.push(
            `Desviación de mezcla en vivo (Fuel Trim ${formatSignedPct(totalFuelTrimPct)}): corregir mezcla antes de evaluar catalizador`
          );
        }
        if (telemetry.coolantTempC !== null) {
          evidence.push(`Temperatura motor al escanear: ${telemetry.coolantTempC} °C`);
        }

        return {
          id: 'corr-catalyst-efficiency',
          tipo: 'correlacionado',
          titulo: hasUpstreamIssue
            ? `Alerta ${catCodes.join('/')} (Catalizador): NO cambiar catalizador sin resolver fallas previas`
            : `Baja eficiencia de catalizador (${catCodes.join('/')}): Descartar fugas y sensores O2 antes de reemplazar`,
          explicacionClara: hasUpstreamIssue
            ? `Aunque aparece ${catCodes.join('/')}, existen fallas previas de encendido, mezcla o sensores de oxígeno (${blockingCauses.join(', ') || 'Fuel Trim fuera de rango'}). Reemplazar el catalizador sin corregir primero la causa raíz destruirá el repuesto nuevo en poco tiempo.`
            : 'El catalizador muestra baja retención de oxígeno, pero una fuga pequeña en el escape o un sensor de oxígeno trasero (S2) lento pueden disparar este código falsamente. Siempre valida escape y sensores O2 antes de invertir en un catalizador.',
          confianzaPct: hasUpstreamIssue ? 94 : 86,
          codigosRelacionados: catCodes,
          evidenciaEnVivo: evidence,
          zonaPrincipal: 'escape_o2',
          zonasSecundarias: ['combustible', 'encendido'],
          planDeAccion: {
            inspeccionarPrimero: [
              ...(hasUpstreamIssue
                ? [
                    `Resolver PRIMERO las fallas de raíz detectadas (${blockingCauses.join(', ') || 'desbalance de Fuel Trim'}) y re-escanear tras completar ciclos de manejo.`,
                  ]
                : []),
              'Inspeccionar visual y acústicamente fugas de gases en múltiple de escape, empaques, bridas y tubo flexible antes del sensor O2 trasero.',
              'Revisar en escáner la respuesta en vivo de los sensores de oxígeno delantero (S1) y trasero (S2) a 2000 RPM; prestar atención a olor a azufre, ruido de cerámica suelta o pérdida de potencia en subidas.',
            ],
            sePuedeLimpiar: [
              'Limpiar conectores eléctricos de los sensores de oxígeno delantero y trasero y sellar fugas menores en juntas de escape.',
              'Realizar mantenimiento básico pendiente (bujías, filtro de aire, limpieza de MAF) si existían desviaciones de mezcla.',
            ],
            reemplazarSiPersiste: [
              'Empaque/flexible de escape con fuga o sensor de oxígeno trasero (B1S2/B2S2) lento/errático.',
              'Convertidor catalítico únicamente como último recurso, después de confirmar escape hermético, mezcla estable, sin misfire y gráfica de O2 trasero imitando al delantero.',
            ],
            urgencia: 'amarillo',
            consejoConduccion:
              'Permite circular al taller con precaución, salvo que percibas pérdida fuerte de potencia, sobrecalentamiento bajo el piso o cascabeleo de monolito roto (señal de catalizador obstruido).',
          },
        };
      },
    },

    // 7. Anomalía en vivo: Sobrecalentamiento sin depender de DTC
    {
      id: 'live-coolant-overheat',
      evaluate: ({ allCodes, telemetry }) => {
        if (telemetry.coolantTempC === null || telemetry.coolantTempC < 106) {
          return null;
        }
        const related = allCodes.has('P0217') ? ['P0217'] : [];
        return {
          id: 'live-coolant-overheat',
          tipo: related.length > 0 ? 'correlacionado' : 'anomalia_en_vivo',
          titulo: `Alerta en vivo: Temperatura de refrigerante crítica (${telemetry.coolantTempC} °C)`,
          explicacionClara:
            'El sensor en tiempo real reporta una temperatura superior al rango seguro de operación (85–102 °C). Actuar a tiempo evita daño severo en la junta de cabeza.',
          confianzaPct: 97,
          codigosRelacionados: related,
          evidenciaEnVivo: [`Refrigerante en vivo (PID 0105): ${telemetry.coolantTempC} °C`],
          zonaPrincipal: 'enfriamiento',
          zonasSecundarias: [],
          planDeAccion: {
            inspeccionarPrimero: [
              'Detener el motor y verificar si los motoventiladores del radiador encienden.',
              'Esperar a que enfríe completamente y revisar nivel de anticongelante y posibles fugas.',
            ],
            sePuedeLimpiar: [
              'Limpiar exterior del radiador si está bloqueado y verificar conectores de relevadores de ventilador.',
            ],
            reemplazarSiPersiste: [
              'Termostato, bomba de agua, tapón de radiador o motoventilador defectuoso.',
            ],
            urgencia: 'rojo',
            consejoConduccion:
              'DETÉN el vehículo inmediatamente en un lugar seguro y apaga el motor.',
          },
        };
      },
    },

    // 8. Anomalía en vivo: Voltaje de batería (apagado < 12.2V) o carga en ralentí (encendido < 13.3V / > 15.1V)
    {
      id: 'live-charging-voltage',
      evaluate: ({ allCodes, telemetry }) => {
        const v = telemetry.controlModuleVoltageV;
        if (v === null) return null;

        const engineRunning = telemetry.rpm !== null && telemetry.rpm >= 450;
        const isWeakBatteryEngineOff = !engineRunning && v < 12.2;
        const isUnderChargingEngineOn = engineRunning && v < 13.3;
        const isOverCharging = v > 15.1;

        if (!isWeakBatteryEngineOff && !isUnderChargingEngineOn && !isOverCharging) {
          return null;
        }

        const related = ['P0562', 'P0563'].filter((c) => allCodes.has(c));
        const hasCommLoss = allCodes.has('U0100');
        const severe =
          (engineRunning && v < 12.2) || (!engineRunning && v < 11.6) || v > 15.5;

        const evidence: string[] = [
          `Voltaje en vivo (PID 0142 / ATRV): ${v.toFixed(2)} V`,
          engineRunning
            ? `Motor encendido a ${telemetry.rpm} rpm (esperado 13.5–14.6 V)`
            : `Motor apagado / switch ON (esperado 12.4–12.7 V)`,
        ];
        if (hasCommLoss) {
          evidence.push(
            'Nota: Existe U0100 activo; el bajo voltaje frecuentemente dispara pérdidas de comunicación falsas con la ECM.'
          );
        }

        const titulo = isOverCharging
          ? `Sobrecarga eléctrica detectada (${v.toFixed(2)} V)`
          : isWeakBatteryEngineOff
            ? `Batería débil o descargada con motor apagado (${v.toFixed(2)} V)`
            : `Sistema de carga deficiente con motor encendido (${v.toFixed(2)} V)`;

        const explicacionClara = isOverCharging
          ? 'El alternador está entregando más de 15.1 V, lo que puede recalentar la batería y dañar módulos electrónicos.'
          : isWeakBatteryEngineOff
            ? 'Con el motor apagado una batería sana debe mantenerse entre 12.4 V y 12.7 V. Lecturas menores a 12.2 V indican batería descargada, sulfatación en terminales o consumo parásito.'
            : 'Con el motor en marcha el alternador debe sostener entre 13.5 V y 14.6 V. Un voltaje inferior a 13.3 V apunta a alternador débil, banda patinando o caída de tensión en bornes y tierras.';

        return {
          id: 'live-charging-voltage',
          tipo: related.length > 0 ? 'correlacionado' : 'anomalia_en_vivo',
          titulo,
          explicacionClara,
          confianzaPct: 93,
          codigosRelacionados: related,
          evidenciaEnVivo: evidence,
          zonaPrincipal: 'electrico',
          zonasSecundarias: [],
          planDeAccion: {
            inspeccionarPrimero: [
              'Medir voltaje directamente en bornes de batería apagado (~12.6V) y encendido en ralentí con luces/A/C encendidos (> 13.5V).',
              'Inspeccionar tensión, rechinido o desgaste de la banda del alternador y medir caída de tensión en cable de tierra al chasis/motor.',
            ],
            sePuedeLimpiar: [
              'Limpiar sulfatación y apretar firmemente terminales de batería, poste positivo del alternador y puntos de tierra al chasis.',
            ],
            reemplazarSiPersiste: [
              isWeakBatteryEngineOff
                ? 'Batería si no retiene carga tras recarga controlada y prueba de esfuerzo.'
                : 'Regulador de voltaje / alternador o banda de accesorios; validar también estado de la batería.',
            ],
            urgencia: severe ? 'rojo' : 'amarillo',
            consejoConduccion: severe
              ? 'Urgencia ALTA: riesgo inminente de que el motor se apague en marcha, no vuelva a arrancar o dañe módulos electrónicos. Acude directo a servicio eléctrico.'
              : 'Revisa batería, terminales y carga del alternador pronto antes de quedar sin arranque.',
          },
        };
      },
    },

    // 9. Alerta temprana en vivo (Pre-DTC): Desviación positiva sostenida de Fuel Trim (tendencia pobre)
    {
      id: 'live-early-fuel-trim-drift',
      evaluate: ({ allCodes, telemetry, totalFuelTrimPct }) => {
        if (allCodes.has('P0171') || allCodes.has('P0174')) {
          return null;
        }
        if (totalFuelTrimPct === null || totalFuelTrimPct < 15) {
          return null;
        }

        return {
          id: 'live-early-fuel-trim-drift',
          tipo: 'anomalia_en_vivo',
          titulo: 'Alerta temprana: Tendencia a mezcla pobre antes de encender Check Engine',
          explicacionClara:
            'Aún no hay código de falla guardado, pero los ajustes de combustible ya superan +15%. Es una señal temprana de sensor MAF ensuciándose o microfuga de vacío.',
          confianzaPct: 80,
          codigosRelacionados: [],
          evidenciaEnVivo: [
            `Fuel Trim total en vivo: ${formatSignedPct(totalFuelTrimPct)} (rango óptimo ±10%)`,
          ],
          zonaPrincipal: 'admision',
          zonasSecundarias: ['combustible'],
          planDeAccion: {
            inspeccionarPrimero: [
              'Revisar filtro de aire y mangueras de admisión/vacío.',
              'Monitorear si el LTFT sigue subiendo en los próximos días.',
            ],
            sePuedeLimpiar: [
              'Limpiar sensor MAF con spray dieléctrico específico y revisar cuerpo de aceleración.',
            ],
            reemplazarSiPersiste: [
              'Filtro de aire saturado o manguera de vacío reseca con fuga.',
            ],
            urgencia: 'amarillo',
            consejoConduccion:
              'Preventivo: puedes seguir conduciendo con normalidad, pero realizar limpieza preventiva ahora evitará una falla mayor.',
          },
        };
      },
    },
  ];
}

// ============================================================================
// UTILIDADES DE MAPA VISUAL, SALUD Y FALLBACK SAE J2012
// ============================================================================

function buildHealthyVehicleFinding(
  telemetry: LiveTelemetrySnapshot,
  totalFuelTrimPct: number | null
): DiagnosticFinding {
  const evidence: string[] = ['0 códigos activos (Modo 03) y 0 pendientes (Modo 07)'];
  if (telemetry.rpm !== null) evidence.push(`Ralentí estable: ${telemetry.rpm} rpm`);
  if (telemetry.coolantTempC !== null) evidence.push(`Refrigerante óptimo: ${telemetry.coolantTempC} °C`);
  if (totalFuelTrimPct !== null) evidence.push(`Mezcla balanceada (Fuel Trim total): ${formatSignedPct(totalFuelTrimPct)}`);
  if (telemetry.mafGramsPerSec !== null) evidence.push(`Flujo MAF normal: ${telemetry.mafGramsPerSec.toFixed(2)} g/s`);
  if (telemetry.controlModuleVoltageV !== null) {
    evidence.push(`Sistema de carga saludable: ${telemetry.controlModuleVoltageV.toFixed(2)} V`);
  }

  return {
    id: 'system-healthy',
    tipo: 'sistema_sano',
    titulo: 'Motor operando dentro de parámetros nominales',
    explicacionClara:
      'No se detectaron códigos de falla ni desviaciones anormales en la mezcla de combustible, flujo de aire, temperatura o sistema de carga.',
    confianzaPct: 98,
    codigosRelacionados: [],
    evidenciaEnVivo: evidence,
    zonaPrincipal: 'admision',
    zonasSecundarias: [],
    planDeAccion: {
      inspeccionarPrimero: [
        'Continuar con el calendario de mantenimiento preventivo (aceite, filtros y bujías).',
      ],
      sePuedeLimpiar: [
        'Limpieza preventiva de filtro de aire y bornes de batería en tu próximo servicio.',
      ],
      reemplazarSiPersiste: ['No se requiere reemplazo de piezas en este momento.'],
      urgencia: 'verde',
      consejoConduccion: 'Vehículo en óptimas condiciones para circular con tranquilidad.',
    },
  };
}

function buildVehicleZoneMap(
  findings: readonly DiagnosticFinding[]
): Record<VehicleZone, VehicleZoneDiagnosticStatus> {
  const result = {} as Record<VehicleZone, VehicleZoneDiagnosticStatus>;

  for (const zone of ALL_VEHICLE_ZONES) {
    const primaryFindings = findings.filter(
      (f) => f.tipo !== 'sistema_sano' && f.zonaPrincipal === zone
    );
    const secondaryFindings = findings.filter(
      (f) => f.tipo !== 'sistema_sano' && f.zonasSecundarias.includes(zone)
    );

    let zoneStatus: UrgencyLevel = 'verde';

    for (const f of primaryFindings) {
      if (URGENCY_WEIGHT[f.planDeAccion.urgencia] > URGENCY_WEIGHT[zoneStatus]) {
        zoneStatus = f.planDeAccion.urgencia;
      }
    }

    // Si solo aparece como zona secundaria de una falla, márcala en amarillo para inspección
    if (zoneStatus === 'verde' && secondaryFindings.length > 0) {
      zoneStatus = 'amarillo';
    }

    const related = [...primaryFindings, ...secondaryFindings];
    const summary =
      primaryFindings[0]?.titulo ??
      (secondaryFindings[0]
        ? `Zona relacionada con: ${secondaryFindings[0].titulo}`
        : 'Sin anomalías detectadas');

    result[zone] = {
      zone,
      label: VEHICLE_ZONE_LABELS[zone],
      status: zoneStatus,
      findingIds: related.map((f) => f.id),
      summary,
    };
  }

  return result;
}

function computeOverallUrgency(findings: readonly DiagnosticFinding[]): UrgencyLevel {
  let worst: UrgencyLevel = 'verde';
  for (const f of findings) {
    if (URGENCY_WEIGHT[f.planDeAccion.urgencia] > URGENCY_WEIGHT[worst]) {
      worst = f.planDeAccion.urgencia;
    }
  }
  return worst;
}

function computeHealthScore(
  findings: readonly DiagnosticFinding[],
  activeCount: number,
  pendingCount: number
): number {
  if (findings.length === 1 && findings[0]?.tipo === 'sistema_sano') {
    return 98;
  }

  let score = 100;
  for (const f of findings) {
    if (f.planDeAccion.urgencia === 'rojo') score -= 32;
    else if (f.planDeAccion.urgencia === 'amarillo') score -= 18;
  }
  score -= Math.min(12, activeCount * 3 + pendingCount * 2);
  return Math.max(10, Math.min(95, score));
}

function buildExecutiveSummary(
  urgency: UrgencyLevel,
  findings: readonly DiagnosticFinding[]
): string {
  const top = findings[0];
  if (!top || top.tipo === 'sistema_sano') {
    return 'Todo en orden: el motor, los sensores en vivo y el sistema de carga trabajan dentro de especificaciones normales.';
  }
  if (urgency === 'rojo') {
    return `Atención urgente requerida: ${top.titulo}. Revisa el plan paso a paso antes de continuar circulando.`;
  }
  return `Se detectó una condición que requiere revisión pronta: ${top.titulo}. Inicia por las inspecciones y limpiezas sugeridas antes de cambiar piezas.`;
}

function buildContextEvidenceForZone(
  zone: VehicleZone,
  telemetry: LiveTelemetrySnapshot,
  totalFuelTrimPct: number | null
): string[] {
  const out: string[] = [];
  if (zone === 'admision' || zone === 'combustible') {
    if (telemetry.mafGramsPerSec !== null) out.push(`MAF en vivo: ${telemetry.mafGramsPerSec.toFixed(2)} g/s`);
    if (totalFuelTrimPct !== null) out.push(`Fuel Trim total: ${formatSignedPct(totalFuelTrimPct)}`);
  } else if (zone === 'enfriamiento') {
    if (telemetry.coolantTempC !== null) out.push(`Refrigerante: ${telemetry.coolantTempC} °C`);
  } else if (zone === 'electrico') {
    if (telemetry.controlModuleVoltageV !== null) {
      out.push(`Voltaje sistema: ${telemetry.controlModuleVoltageV.toFixed(2)} V`);
    }
  } else if (zone === 'encendido' || zone === 'distribucion_vvt') {
    if (telemetry.rpm !== null) out.push(`RPM en vivo: ${telemetry.rpm} rpm`);
  }
  return out;
}

function buildFallbackDtcKnowledge(code: string): DtcKnowledgeEntry {
  const zone = inferZoneFromSaeJ2012(code);
  const isCriticalFamily = /^P0[23]/.test(code);

  return {
    code,
    titulo: `Código OBD-II ${code} (${VEHICLE_ZONE_LABELS[zone]})`,
    explicacionClara:
      `Código registrado en la ECU correspondiente al área de ${VEHICLE_ZONE_LABELS[zone].toLowerCase()}. Aunque es un código específico o menos común, sigue el orden de inspección básica antes de reemplazar componentes.`,
    sintomasComunes: ['Testigo Check Engine encendido', 'Posible alteración en rendimiento o consumo'],
    zonaPrincipal: zone,
    zonasSecundarias: [],
    planDeAccion: {
      inspeccionarPrimero: [
        'Inspeccionar visualmente conectores, arneses y mangueras relacionadas en esta zona.',
        'Revisar datos en vivo y verificar si el código reaparece tras una prueba de manejo controlada.',
      ],
      sePuedeLimpiar: [
        'Limpiar conectores eléctricos del sensor o actuador asociado con limpiador de contactos dieléctrico.',
      ],
      reemplazarSiPersiste: [
        'Confirmar con multímetro u osciloscopio la pieza defectuosa según manual del fabricante antes de sustituir.',
      ],
      urgencia: isCriticalFamily ? 'rojo' : 'amarillo',
      consejoConduccion: isCriticalFamily
        ? 'Atender cuanto antes; evita exigir el motor si notas vibraciones o pérdida de potencia.'
        : 'Conduce con moderación y programa diagnóstico detallado en taller.',
    },
  };
}

function inferZoneFromSaeJ2012(code: string): VehicleZone {
  const prefix = code[0];
  const sub = code[2];
  if (prefix === 'U' || prefix === 'B') return 'electrico';
  if (prefix === 'P') {
    if (sub === '0') return 'distribucion_vvt';
    if (sub === '1') return 'admision';
    if (sub === '2') return 'combustible';
    if (sub === '3') return 'encendido';
    if (sub === '4') return 'escape_o2';
    if (sub === '5') return 'electrico';
  }
  return 'admision';
}

function formatSignedPct(value: number): string {
  const rounded = roundTo(value, 1);
  return `${rounded >= 0 ? '+' : ''}${rounded}%`;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
