// Stylelint: the recommended rules only (mistakes, not formatting): unknown properties, units and pseudo-classes,
// invalid values, and a selector repeated in one file (a later copy quietly overriding an earlier one).
export default {
  extends: ['stylelint-config-recommended'],
  rules: {
    // It flags a less specific selector after a more specific one for any element, which in these stylesheets is
    // nearly always two unrelated components that never meet; it would be noise, not a finding.
    'no-descending-specificity': null,
  },
};
