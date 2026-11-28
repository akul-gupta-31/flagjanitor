// Normalized, invented Flagsmith records, returned only when mode="demo".
const environments = [
  { id: 11, name: 'Staging' },
  { id: 12, name: 'Production' },
];
const records = [
  ['checkout_v2', 'on', [true, true]],
  ['invoice_v2', 'on', [true, true]],
  ['express_shipping', null, [true, false]],
  ['offer_student', null, [false, false]],
  ['winter_banner', null, [false, false]],
];
export function demoFlags() {
  return {
    project: { id: 1, name: 'Parcel Shop (fixture)' },
    environments: structuredClone(environments),
    flags: records.map(([key, intent, values], index) => ({
      id: index + 1,
      key,
      intent,
      type: 'STANDARD',
      archived: false,
      stage: 'live',
      environments: environments.map((env, i) => {
        const rules =
          key === 'invoice_v2' && i === 1 ? [{ segment: 'Legacy billing', enabled: false }] : [];
        return {
          ...env,
          enabled: values[i],
          plain_boolean: true,
          segment_overrides: rules.length,
          identity_overrides: 0,
          prerequisites: 0,
          rules,
        };
      }),
    })),
  };
}
