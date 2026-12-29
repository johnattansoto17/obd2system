import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppIcon } from '../components/common/AppIcon';
import {
  getCatalogFamilies,
  getSiblingTrims,
} from '../data/vehicleCatalog';
import type { VehicleTrimSpec } from '../data/vehicleCatalog';
import { CloudSyncService } from '../services/CloudSyncService';
import { useDiagnosticStore } from '../store/useDiagnosticStore';
import { COLORS, FONT_FAMILY, RADIUS } from '../theme/tokens';
import {
  buildVehicleSummaryText,
  copySummaryText,
  downloadOrShareSummaryText,
} from '../utils/vehicleSummaryText';

interface VehicleSheetScreenProps {
  onBack: () => void;
  onOpenSensors: () => void;
  onOpenFaults: () => void;
}

const syncService = new CloudSyncService();
const FAMILIES = getCatalogFamilies();

export function VehicleSheetScreen({
  onBack,
  onOpenSensors,
  onOpenFaults,
}: VehicleSheetScreenProps) {
  const {
    report,
    permanentDtcs,
    sensorReadings,
    activeTransportType,
    vehicleProfilesLoaded,
    loadVehicleProfiles,
    saveVehicleProfile,
    getActiveVehicleSpec,
  } = useDiagnosticStore();

  const [editing, setEditing] = useState(false);
  const [showFamilies, setShowFamilies] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [nhtsaLabel, setNhtsaLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!vehicleProfilesLoaded) {
      void loadVehicleProfiles();
    }
  }, [vehicleProfilesLoaded, loadVehicleProfiles]);

  const { key, trim, profile, matchedByVin } = getActiveVehicleSpec();
  const siblings = useMemo(() => getSiblingTrims(trim), [trim]);
  const vin = report?.vin ? report.vin.trim().toUpperCase() : null;
  const isDemo = activeTransportType === 'mock_simulator';

  // Form states for manual edits
  const [nicknameInput, setNicknameInput] = useState(profile?.nickname ?? '');
  const [odometerInput, setOdometerInput] = useState(
    profile?.odometerKm !== null && profile?.odometerKm !== undefined
      ? String(profile.odometerKm)
      : ''
  );
  const [lastOilInput, setLastOilInput] = useState(
    profile?.lastOilChangeKm !== null && profile?.lastOilChangeKm !== undefined
      ? String(profile.lastOilChangeKm)
      : ''
  );
  const [tankInput, setTankInput] = useState(
    profile?.customTankLiters !== null && profile?.customTankLiters !== undefined
      ? String(profile.customTankLiters)
      : String(trim.fuelTankLiters)
  );
  const [fuelPctInput, setFuelPctInput] = useState(
    profile?.manualFuelPct !== null && profile?.manualFuelPct !== undefined
      ? String(profile.manualFuelPct)
      : ''
  );

  useEffect(() => {
    setNicknameInput(profile?.nickname ?? '');
    setOdometerInput(
      profile?.odometerKm !== null && profile?.odometerKm !== undefined
        ? String(profile.odometerKm)
        : ''
    );
    setLastOilInput(
      profile?.lastOilChangeKm !== null && profile?.lastOilChangeKm !== undefined
        ? String(profile.lastOilChangeKm)
        : ''
    );
    setTankInput(
      profile?.customTankLiters !== null && profile?.customTankLiters !== undefined
        ? String(profile.customTankLiters)
        : String(trim.fuelTankLiters)
    );
    setFuelPctInput(
      profile?.manualFuelPct !== null && profile?.manualFuelPct !== undefined
        ? String(profile.manualFuelPct)
        : ''
    );
  }, [key, profile, trim.fuelTankLiters]);

  // Lookup opcional NHTSA para mostrar el año/modelo exacto si hay VIN real
  useEffect(() => {
    let alive = true;
    setNhtsaLabel(null);
    if (!vin || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin) || !syncService.isConfigured()) {
      return;
    }
    syncService
      .lookupVin(vin)
      .then((res) => {
        if (alive && res?.profile?.displayLabel) {
          setNhtsaLabel(res.profile.displayLabel);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [vin]);

  // Cálculos en vivo: Combustible y Aceite
  const tankLiters = profile?.customTankLiters ?? trim.fuelTankLiters;
  const obdFuelPct = sensorReadings['012F']?.value ?? null;
  const fuelPct = obdFuelPct ?? profile?.manualFuelPct ?? null;
  const fuelLitersLeft = fuelPct !== null ? (tankLiters * fuelPct) / 100 : null;
  const estRangeCity = fuelLitersLeft !== null ? Math.round(fuelLitersLeft * trim.cityKmL) : null;
  const estRangeHwy = fuelLitersLeft !== null ? Math.round(fuelLitersLeft * trim.highwayKmL) : null;

  const oilRemainingKm =
    profile?.odometerKm !== null &&
    profile?.odometerKm !== undefined &&
    profile?.lastOilChangeKm !== null &&
    profile?.lastOilChangeKm !== undefined
      ? trim.oil.intervalKm - (profile.odometerKm - profile.lastOilChangeKm)
      : null;

  const fuelColor =
    fuelPct === null
      ? COLORS.textMuted
      : fuelPct <= 12
        ? COLORS.danger
        : fuelPct <= 25
          ? COLORS.warn
          : COLORS.ok;

  const oilColor =
    oilRemainingKm === null
      ? COLORS.accent
      : oilRemainingKm < 0
        ? COLORS.danger
        : oilRemainingKm <= 1000
          ? COLORS.warn
          : COLORS.ok;

  const distSinceClear = sensorReadings['0131']?.value ?? null;
  const distWithMil = sensorReadings['0121']?.value ?? null;
  const rpm = sensorReadings['010C']?.value ?? null;
  const coolant = sensorReadings['0105']?.value ?? null;
  const voltage = sensorReadings['0142']?.value ?? null;

  const summaryText = useMemo(
    () =>
      buildVehicleSummaryText({
        trim,
        profile,
        vin,
        report,
        permanentDtcs,
        sensorReadings,
        isDemoMode: isDemo,
      }),
    [trim, profile, vin, report, permanentDtcs, sensorReadings, isDemo]
  );

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleSelectTrim = (nextTrim: VehicleTrimSpec) => {
    void saveVehicleProfile({
      key,
      trimId: nextTrim.id,
      customTankLiters: null,
    });
    setShowFamilies(false);
    showNotice(`Versión seleccionada: ${nextTrim.displayName}`);
  };

  const handleSaveManual = () => {
    const parseOptNum = (raw: string): number | null => {
      const cleaned = raw.replace(/[^0-9.]/g, '').trim();
      if (!cleaned) return null;
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : null;
    };
    const odo = parseOptNum(odometerInput);
    const oilKm = parseOptNum(lastOilInput);
    const tank = parseOptNum(tankInput);
    const fp = parseOptNum(fuelPctInput);

    void saveVehicleProfile({
      key,
      trimId: trim.id,
      nickname: nicknameInput.trim(),
      odometerKm: odo !== null ? Math.round(odo) : null,
      lastOilChangeKm: oilKm !== null ? Math.round(oilKm) : null,
      customTankLiters: tank !== null && tank > 0 && tank !== trim.fuelTankLiters ? tank : null,
      manualFuelPct: fp !== null ? Math.max(0, Math.min(100, fp)) : null,
    });
    setEditing(false);
    showNotice('Datos guardados en este dispositivo.');
  };

  const handleDownload = async () => {
    const slug = trim.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
    const res = await downloadOrShareSummaryText(`resumen-${slug}.txt`, summaryText);
    if (res === 'downloaded') showNotice('Resumen descargado (.txt).');
    else if (res === 'shared') showNotice('Resumen listo para compartir.');
    else showNotice('No se pudo exportar; usa Copiar texto.');
  };

  const handleCopy = async () => {
    const ok = await copySummaryText(summaryText);
    showNotice(ok ? 'Resumen copiado al portapapeles.' : 'No se pudo copiar automáticamente.');
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.inner}>
        {/* Navegación superior */}
        <View style={styles.topRow}>
          <Pressable style={styles.backBtn} onPress={onBack}>
            <AppIcon name="arrowLeft" size={14} color={COLORS.textSecondary} />
            <Text style={styles.backText}>Menú</Text>
          </Pressable>
          <View style={styles.navRight}>
            <Pressable style={styles.navPill} onPress={onOpenSensors}>
              <Text style={styles.navPillText}>Sensores</Text>
            </Pressable>
            <Pressable style={styles.navPill} onPress={onOpenFaults}>
              <Text style={styles.navPillText}>Fallas</Text>
            </Pressable>
          </View>
        </View>

        {toast ? (
          <View style={styles.toastBox}>
            <AppIcon name="check" size={13} color={COLORS.ok} />
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        ) : null}

        {/* HERO: Vehículo seleccionado + variantes en gris abajo */}
        <View style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroIconBox}>
              <AppIcon name="truck" size={20} color={COLORS.accent} strokeWidth={1.6} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.badgeRow}>
                <View style={styles.activeBadge}>
                  <View style={styles.activeDot} />
                  <Text style={styles.activeBadgeText}>
                    {matchedByVin ? 'DETECTADA POR VIN' : 'SELECCIONADA'}
                  </Text>
                </View>
                {isDemo ? (
                  <View style={styles.demoTag}>
                    <Text style={styles.demoTagText}>DEMO</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.heroTitle}>{trim.displayName}</Text>
              {profile?.nickname ? (
                <Text style={styles.nicknameText}>“{profile.nickname}”</Text>
              ) : null}
              <Text style={styles.heroSub}>
                {trim.cabType} · {trim.engineLabel} · {trim.horsepower} HP
              </Text>
              {nhtsaLabel ? (
                <Text style={styles.nhtsaText}>NHTSA VIN: {nhtsaLabel}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.heroActions}>
            <Pressable
              style={styles.heroBtn}
              onPress={() => setEditing((v) => !v)}
            >
              <Text style={styles.heroBtnText}>
                {editing ? 'Cerrar edición' : 'Editar km / aceite / tanque'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.heroBtn, styles.heroBtnSecondary]}
              onPress={() => setShowFamilies((v) => !v)}
            >
              <Text style={styles.heroBtnSecondaryText}>
                {showFamilies ? 'Ocultar modelos' : 'Cambiar modelo'}
              </Text>
            </Pressable>
          </View>

          {/* Selector rápido de familia (Silverado, Captiva, Town & Country, etc.) */}
          {showFamilies && (
            <View style={styles.familyBox}>
              <Text style={styles.microLabel}>CAMBIAR VEHÍCULO / FAMILIA</Text>
              <View style={styles.familyGrid}>
                {FAMILIES.map((fam) => {
                  const isCurrent = fam.familyKey === trim.familyKey;
                  return (
                    <Pressable
                      key={fam.familyKey}
                      style={[styles.familyChip, isCurrent && styles.familyChipActive]}
                      onPress={() => handleSelectTrim(fam)}
                    >
                      <Text
                        style={[
                          styles.familyChipText,
                          isCurrent && { color: COLORS.textPrimary, fontWeight: '600' },
                        ]}
                      >
                        {fam.familyLabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Variantes de la misma línea en gris (la actual resaltada) */}
          <View style={styles.variantsWrap}>
            <Text style={styles.microLabel}>
              VERSIONES DE {trim.familyLabel.toUpperCase()}
            </Text>
            {siblings.map((v) => {
              const selected = v.id === trim.id;
              return (
                <Pressable
                  key={v.id}
                  style={[styles.variantRow, selected && styles.variantRowSelected]}
                  onPress={() => handleSelectTrim(v)}
                >
                  <View
                    style={[
                      styles.radioOuter,
                      selected && { borderColor: COLORS.accent },
                    ]}
                  >
                    {selected ? <View style={styles.radioInner} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.variantTitle,
                        !selected && styles.variantTitleMuted,
                      ]}
                    >
                      {v.displayName}
                    </Text>
                    <Text style={styles.variantMeta}>
                      {v.cabType} · {v.displacementL}L {v.cylinders} cil. · {v.fuelTankLiters} L · Aceite {v.oil.capacityLiters} L
                    </Text>
                  </View>
                  {selected ? (
                    <Text style={styles.variantSelectedTag}>ACTUAL</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Formulario inline de edición */}
        {editing && (
          <View style={styles.editCard}>
            <Text style={styles.microLabel}>DATOS PERSONALES DEL VEHÍCULO</Text>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Apodo (ej. Mi Silverado, Captiva de papá)</Text>
              <TextInput
                value={nicknameInput}
                onChangeText={setNicknameInput}
                placeholder="Ej. Mi Silverado LT"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
              />
            </View>
            <View style={styles.inputRow}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>Kilometraje actual (km)</Text>
                <TextInput
                  value={odometerInput}
                  onChangeText={setOdometerInput}
                  keyboardType="numeric"
                  placeholder="Ej. 124500"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.inputMono}
                />
              </View>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>Último cambio aceite (km)</Text>
                <TextInput
                  value={lastOilInput}
                  onChangeText={setLastOilInput}
                  keyboardType="numeric"
                  placeholder="Ej. 120000"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.inputMono}
                />
              </View>
            </View>
            <View style={styles.inputRow}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>Capacidad tanque (L)</Text>
                <TextInput
                  value={tankInput}
                  onChangeText={setTankInput}
                  keyboardType="numeric"
                  placeholder={String(trim.fuelTankLiters)}
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.inputMono}
                />
              </View>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>Gasolina manual (%)</Text>
                <TextInput
                  value={fuelPctInput}
                  onChangeText={setFuelPctInput}
                  keyboardType="numeric"
                  placeholder={obdFuelPct !== null ? `OBD: ${Math.round(obdFuelPct)}%` : 'Ej. 25'}
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.inputMono}
                />
              </View>
            </View>
            <Pressable style={styles.saveBtn} onPress={handleSaveManual}>
              <AppIcon name="check" size={14} color="#93C5FD" />
              <Text style={styles.saveBtnText}>Guardar datos</Text>
            </Pressable>
          </View>
        )}

        {/* TANQUE + ACEITE (2 tarjetas clave) */}
        <View style={styles.duoRow}>
          <View style={styles.metricCard}>
            <View style={styles.metricHead}>
              <AppIcon name="fuel" size={15} color={fuelColor} />
              <Text style={styles.metricKicker}>COMBUSTIBLE</Text>
            </View>
            <Text style={styles.metricBig}>
              {fuelLitersLeft !== null ? `${fuelLitersLeft.toFixed(1)}` : '—'}{' '}
              <Text style={styles.metricUnit}>/ {tankLiters} L</Text>
            </Text>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${fuelPct !== null ? Math.min(100, Math.max(0, fuelPct)) : 0}%`,
                    backgroundColor: fuelColor,
                  },
                ]}
              />
            </View>
            <Text style={styles.metricSub}>
              {fuelPct !== null
                ? `${Math.round(fuelPct)}% (${obdFuelPct !== null ? 'OBD 012F' : 'manual'})`
                : 'Conecta OBD o captura %'}
            </Text>
            {estRangeCity !== null && estRangeHwy !== null ? (
              <Text style={styles.metricFoot}>
                Autonomía: ~{estRangeCity}–{estRangeHwy} km
              </Text>
            ) : null}
          </View>

          <View style={styles.metricCard}>
            <View style={styles.metricHead}>
              <AppIcon name="droplet" size={15} color={oilColor} />
              <Text style={styles.metricKicker}>ACEITE MOTOR</Text>
            </View>
            <Text style={styles.metricBig}>
              {trim.oil.capacityLiters} <Text style={styles.metricUnit}>L</Text>{' '}
              <Text style={styles.oilVis}>· {trim.oil.viscosity}</Text>
            </Text>
            <Text style={styles.metricSub}>{trim.oil.specStandard}</Text>
            <Text style={styles.metricSub}>Filtro: {trim.oil.filterRef}</Text>
            <Text style={[styles.metricFoot, { color: oilColor }]}>
              {oilRemainingKm === null
                ? `Cada ${trim.oil.intervalKm.toLocaleString('es-MX')} km`
                : oilRemainingKm >= 0
                  ? `Faltan ${oilRemainingKm.toLocaleString('es-MX')} km`
                  : `Vencido ${Math.abs(oilRemainingKm).toLocaleString('es-MX')} km`}
            </Text>
          </View>
        </View>

        {/* Ficha técnica detallada */}
        <View style={styles.specCard}>
          <Text style={styles.microLabel}>FICHA TÉCNICA Y ESTADO</Text>
          <SpecRow label="Cabina / Carrocería" value={`${trim.cabType} (${trim.bodyClass})`} />
          <SpecRow label="Motor" value={`${trim.engineLabel} · ${trim.cylinders} cil.`} />
          <SpecRow label="Potencia / Torque" value={`${trim.horsepower} HP · ${trim.torqueNm} Nm`} />
          <SpecRow label="Tracción / Transmisión" value={`${trim.drivetrain} · ${trim.transmission}`} />
          <SpecRow label="Años de referencia" value={trim.yearRange} />
          <SpecRow label="Gasolina recomendada" value={trim.fuelType} />
          <SpecRow label="Rendimiento ref." value={`${trim.cityKmL} ciudad · ${trim.highwayKmL} carr. km/L`} />
          <SpecRow label="Anticongelante" value={`${trim.coolantLiters} L · ${trim.coolantSpec}`} />
          <SpecRow label="Presión de llantas" value={trim.tirePressurePsi} />
          <SpecRow label="Batería de referencia" value={trim.batterySpec} />
          <SpecRow label="VIN" value={vin ?? 'Sin lectura OBD'} mono />
          <SpecRow
            label="Kilometraje (odómetro)"
            value={
              profile?.odometerKm !== null && profile?.odometerKm !== undefined
                ? `${profile.odometerKm.toLocaleString('es-MX')} km`
                : 'Sin capturar'
            }
            mono
          />
          {distSinceClear !== null ? (
            <SpecRow label="Desde último borrado (0131)" value={`${Math.round(distSinceClear)} km`} mono />
          ) : null}
          {distWithMil !== null ? (
            <SpecRow label="Con Check Engine activo (0121)" value={`${Math.round(distWithMil)} km`} mono />
          ) : null}
          <SpecRow
            label="Lectura viva OBD"
            value={`${rpm !== null ? `${Math.round(rpm)} rpm` : '—'} · ${coolant !== null ? `${Math.round(coolant)} °C` : '—'} · ${voltage !== null ? `${voltage.toFixed(1)} V` : '—'}`}
            mono
          />
          {trim.notes ? <Text style={styles.noteText}>{trim.notes}</Text> : null}
        </View>

        {/* Exportar resumen */}
        <View style={styles.exportCard}>
          <Text style={styles.microLabel}>EXPORTAR RESUMEN</Text>
          <View style={styles.exportRow}>
            <Pressable style={[styles.exportBtn, styles.exportPrimary]} onPress={() => void handleDownload()}>
              <AppIcon name="download" size={14} color="#93C5FD" />
              <Text style={[styles.exportText, { color: '#93C5FD' }]}>Descargar .txt</Text>
            </Pressable>
            <Pressable style={styles.exportBtn} onPress={() => void handleCopy()}>
              <AppIcon name="copy" size={14} color={COLORS.textPrimary} />
              <Text style={styles.exportText}>Copiar texto</Text>
            </Pressable>
          </View>
          <Pressable onPress={() => setShowPreview((v) => !v)} style={styles.previewToggle}>
            <Text style={styles.previewToggleText}>
              {showPreview ? 'Ocultar vista previa' : 'Ver vista previa del texto'}
            </Text>
          </Pressable>
          {showPreview ? (
            <View style={styles.previewBox}>
              <Text style={styles.previewText} selectable>
                {summaryText}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.disclaimer}>
          Nota: las capacidades de tanque, aceite y refacciones son referencias típicas de fábrica. Confirma siempre contra el manual de propietario del año exacto.
        </Text>
      </View>
    </ScrollView>
  );
}

function SpecRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={styles.specRow}>
      <Text style={styles.specLabel}>{label}</Text>
      <Text style={[styles.specValue, mono && styles.specValueMono]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 18, paddingBottom: 44, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 740, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  backText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  navRight: { flexDirection: 'row', gap: 6 },
  navPill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navPillText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11, fontWeight: '500' },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.okSoft,
    borderWidth: 1,
    borderColor: COLORS.okBorder,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  toastText: { fontFamily: FONT_FAMILY.sans, color: '#9BE5CA', fontSize: 11.5, fontWeight: '500' },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 14,
  },
  heroHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  activeDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: COLORS.accent },
  activeBadgeText: { fontFamily: FONT_FAMILY.mono, fontSize: 8.5, fontWeight: '600', color: '#93C5FD', letterSpacing: 0.7 },
  demoTag: {
    backgroundColor: COLORS.warnSoft,
    borderWidth: 1,
    borderColor: COLORS.warnBorder,
    borderRadius: RADIUS.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  demoTagText: { fontFamily: FONT_FAMILY.mono, fontSize: 8.5, fontWeight: '600', color: COLORS.warn },
  heroTitle: { fontFamily: FONT_FAMILY.sans, fontSize: 19, fontWeight: '600', color: COLORS.textPrimary, letterSpacing: -0.3 },
  nicknameText: { fontFamily: FONT_FAMILY.sans, fontSize: 12, color: COLORS.accent, fontWeight: '500', marginTop: 1 },
  heroSub: { fontFamily: FONT_FAMILY.sans, fontSize: 12, color: COLORS.textSecondary, marginTop: 3 },
  nhtsaText: { fontFamily: FONT_FAMILY.mono, fontSize: 10, color: COLORS.textMuted, marginTop: 3 },
  heroActions: { flexDirection: 'row', gap: 8 },
  heroBtn: {
    flex: 1,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.sm,
    paddingVertical: 9,
    alignItems: 'center',
  },
  heroBtnText: { fontFamily: FONT_FAMILY.sans, color: '#93C5FD', fontSize: 11.5, fontWeight: '600' },
  heroBtnSecondary: { backgroundColor: COLORS.surfaceInset, borderColor: COLORS.borderStrong },
  heroBtnSecondaryText: { fontFamily: FONT_FAMILY.sans, color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '500' },
  familyBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 12,
    gap: 8,
  },
  familyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  familyChip: {
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  familyChipActive: { borderColor: COLORS.accentBorder, backgroundColor: COLORS.accentSoft },
  familyChipText: { fontFamily: FONT_FAMILY.sans, fontSize: 11, color: COLORS.textMuted },
  variantsWrap: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 12,
    gap: 6,
  },
  microLabel: {
    fontFamily: FONT_FAMILY.mono,
    fontSize: 9.5,
    fontWeight: '600',
    color: COLORS.textMuted,
    letterSpacing: 1.1,
    marginBottom: 2,
  },
  variantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 11,
    paddingVertical: 9,
    opacity: 0.72,
  },
  variantRowSelected: {
    opacity: 1,
    borderColor: COLORS.accentBorder,
    backgroundColor: COLORS.surfaceElevated,
  },
  radioOuter: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: COLORS.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: COLORS.accent },
  variantTitle: { fontFamily: FONT_FAMILY.sans, fontSize: 12.5, fontWeight: '600', color: COLORS.textPrimary },
  variantTitleMuted: { fontWeight: '500', color: COLORS.textSecondary },
  variantMeta: { fontFamily: FONT_FAMILY.mono, fontSize: 9.5, color: COLORS.textMuted, marginTop: 1 },
  variantSelectedTag: { fontFamily: FONT_FAMILY.mono, fontSize: 8.5, fontWeight: '600', color: COLORS.accent, letterSpacing: 0.6 },
  editCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 15,
    gap: 10,
  },
  inputRow: { flexDirection: 'row', gap: 10 },
  inputGroup: { gap: 4 },
  inputLabel: { fontFamily: FONT_FAMILY.sans, fontSize: 10.5, color: COLORS.textSecondary, fontWeight: '500' },
  input: {
    fontFamily: FONT_FAMILY.sans,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: COLORS.textPrimary,
    fontSize: 12.5,
  },
  inputMono: {
    fontFamily: FONT_FAMILY.mono,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: COLORS.textPrimary,
    fontSize: 12.5,
  },
  saveBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
    borderRadius: RADIUS.sm,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  saveBtnText: { fontFamily: FONT_FAMILY.sans, color: '#93C5FD', fontSize: 12, fontWeight: '600' },
  duoRow: { flexDirection: 'row', gap: 10 },
  metricCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 6,
  },
  metricHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricKicker: { fontFamily: FONT_FAMILY.mono, fontSize: 9, fontWeight: '600', color: COLORS.textMuted, letterSpacing: 1 },
  metricBig: { fontFamily: FONT_FAMILY.mono, fontSize: 18, fontWeight: '600', color: COLORS.textPrimary, fontVariant: ['tabular-nums'] },
  metricUnit: { fontSize: 11.5, color: COLORS.textMuted, fontWeight: '500' },
  oilVis: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
  barTrack: { height: 5, borderRadius: 3, backgroundColor: '#1A2230', overflow: 'hidden', marginVertical: 2 },
  barFill: { height: '100%', borderRadius: 3 },
  metricSub: { fontFamily: FONT_FAMILY.sans, fontSize: 10.5, color: COLORS.textSecondary },
  metricFoot: { fontFamily: FONT_FAMILY.mono, fontSize: 10, color: COLORS.textPrimary, marginTop: 2 },
  specCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 2,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#141B26',
  },
  specLabel: { fontFamily: FONT_FAMILY.sans, fontSize: 11.5, color: COLORS.textSecondary, flex: 1 },
  specValue: { fontFamily: FONT_FAMILY.sans, fontSize: 11.5, color: COLORS.textPrimary, fontWeight: '500', textAlign: 'right', flex: 1.2 },
  specValueMono: { fontFamily: FONT_FAMILY.mono, fontSize: 11 },
  noteText: { fontFamily: FONT_FAMILY.sans, fontSize: 11, color: COLORS.textMuted, lineHeight: 16, marginTop: 8 },
  exportCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 10,
  },
  exportRow: { flexDirection: 'row', gap: 8 },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportPrimary: { backgroundColor: COLORS.accentSoft, borderColor: COLORS.accentBorder },
  exportText: { fontFamily: FONT_FAMILY.sans, fontSize: 12, fontWeight: '600', color: COLORS.textPrimary },
  previewToggle: { alignItems: 'center', paddingVertical: 2 },
  previewToggleText: { fontFamily: FONT_FAMILY.mono, fontSize: 10, color: COLORS.accent, letterSpacing: 0.4 },
  previewBox: {
    backgroundColor: COLORS.surfaceInset,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 11,
  },
  previewText: { fontFamily: FONT_FAMILY.mono, fontSize: 10, color: COLORS.textSecondary, lineHeight: 15 },
  disclaimer: { fontFamily: FONT_FAMILY.sans, fontSize: 10.5, color: COLORS.textMuted, textAlign: 'center', lineHeight: 15, paddingHorizontal: 10 },
});
