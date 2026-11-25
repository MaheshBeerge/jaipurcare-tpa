const FREE_TEXT_ICD_HINTS = [
  { pattern: /dengue|ns1|low platelet/i, suggestedCode: 'A90', label: 'Dengue fever [classical dengue]' },
  { pattern: /sugar|diabet|hba1c|hyperglyc/i, suggestedCode: 'E11.9', label: 'Type 2 diabetes mellitus without complications' },
  { pattern: /\bbp\b|hypertens|high blood pressure/i, suggestedCode: 'I10', label: 'Essential (primary) hypertension' },
  { pattern: /chest pain|angina|troponin/i, suggestedCode: 'I20.9', label: 'Angina pectoris, unspecified' },
  { pattern: /typhoid|widal|enteric/i, suggestedCode: 'A01.0', label: 'Typhoid fever' },
  { pattern: /pneumon|lower resp|consolidation/i, suggestedCode: 'J18.9', label: 'Pneumonia, unspecified organism' },
  { pattern: /\buti\b|urinary|burning micturition/i, suggestedCode: 'N39.0', label: 'Urinary tract infection, site not specified' },
  { pattern: /fracture|trauma|rta/i, suggestedCode: 'S82.9', label: 'Fracture of lower leg, unspecified' },
  { pattern: /cataract|blurry vision/i, suggestedCode: 'H26.9', label: 'Unspecified cataract' },
  { pattern: /viral fever|pyrexia|fever/i, suggestedCode: 'R50.9', label: 'Fever, unspecified' },
];

export function suggestIcdCode(diagnosisText) {
  if (!diagnosisText) return null;
  for (const rule of FREE_TEXT_ICD_HINTS) {
    if (rule.pattern.test(diagnosisText)) {
      return { code: rule.suggestedCode, label: rule.label };
    }
  }
  return null;
}

export function computeAdmissionQualityFlags({ diagnosisCode, diagnosisText, admittedAt, dischargeDate, dischargeStatus, isPotentialDuplicate }) {
  const flags = [];
  if (!diagnosisCode || !String(diagnosisCode).trim()) {
    flags.push('FREE_TEXT_DIAGNOSIS');
  }
  const admittedTime = admittedAt ? new Date(admittedAt).getTime() : NaN;
  const ageDays = Number.isFinite(admittedTime) ? (Date.now() - admittedTime) / (1000 * 60 * 60 * 24) : 0;

  if (!dischargeDate && (dischargeStatus === 'missing_discharge' || dischargeStatus === 'discharged' || ageDays > 30)) {
    flags.push('MISSING_DISCHARGE_DATE');
  }
  if (dischargeDate && admittedAt && new Date(dischargeDate) < new Date(admittedAt)) {
    flags.push('INVALID_DATE_RANGE');
  }
  if (isPotentialDuplicate) {
    flags.push('DUPLICATE_PATIENT_ID');
  }
  if (!diagnosisText || diagnosisText.trim().length < 4) {
    flags.push('INCOMPLETE_CLINICAL_NOTE');
  }
  return flags;
}
