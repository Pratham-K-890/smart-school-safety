// Fixed checklist templates. Frontend renders these via GET /api/inspections/templates.
const safety = [
  { key: 'fire_extinguishers_valid', label: 'Fire extinguishers present and within expiry' },
  { key: 'fire_alarm_working', label: 'Fire alarm / smoke detectors working' },
  { key: 'emergency_exits_clear', label: 'Emergency exits clearly marked and unobstructed' },
  { key: 'evacuation_plan_displayed', label: 'Evacuation plan displayed on each floor' },
  { key: 'first_aid_kit_stocked', label: 'First aid kit stocked and accessible' },
  { key: 'electrical_wiring_safe', label: 'Electrical wiring and switchboards safe' },
  { key: 'structure_sound', label: 'Buildings free of major cracks or structural damage' },
  { key: 'drinking_water_safe', label: 'Safe drinking water available' },
  { key: 'boundary_wall_gate_secure', label: 'Boundary wall and gate secure' },
  { key: 'cctv_operational', label: 'CCTV / surveillance operational' },
  { key: 'drill_held_recently', label: 'Safety drill held in the last 6 months' },
  { key: 'staff_emergency_contacts', label: 'Emergency contact numbers displayed and staff trained' },
];

const inclusivity = [
  { key: 'ramp_available', label: 'Ramps with handrails at main entrances' },
  { key: 'accessible_toilet', label: 'Accessible toilet for students with disabilities' },
  { key: 'separate_girls_toilets', label: 'Separate, functional toilets for girls' },
  { key: 'sanitary_disposal', label: 'Sanitary pad disposal / dispensing facility' },
  { key: 'accessible_classrooms', label: 'Ground-floor or lift access to classrooms' },
  { key: 'braille_signage', label: 'Braille / tactile signage and clear visual signage' },
  { key: 'accessible_furniture', label: 'Adjustable or accessible furniture available' },
  { key: 'special_educator', label: 'Special educator or resource support available' },
  { key: 'learning_aids', label: 'Assistive learning materials available' },
  { key: 'safe_pathways', label: 'Safe, even pathways around campus' },
];

module.exports = { templates: { safety, inclusivity } };
