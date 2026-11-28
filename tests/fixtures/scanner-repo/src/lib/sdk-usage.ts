import flagsmith from 'flagsmith';

// Direct SDK read inside a conditional: a definite reference.
export function seasonalBanner() {
  return flagsmith.hasFeature('holiday_banner_2025') ? 'Happy holidays' : '';
}

// Runtime-built key through the SDK: a possible match for every "promo_" flag.
export function promoActive(campaign: string) {
  return flagsmith.hasFeature(`promo_${campaign}`);
}
