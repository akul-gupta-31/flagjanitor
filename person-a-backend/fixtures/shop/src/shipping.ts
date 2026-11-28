import flagsmith from '@flagsmith/flagsmith';

export function shippingLabel() {
  return flagsmith.hasFeature('express_shipping') ? 'Next-day delivery' : 'Standard delivery';
}
