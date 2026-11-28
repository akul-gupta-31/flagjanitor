import flagsmith from '@flagsmith/flagsmith';

export function offerBadge(region: string) {
  return flagsmith.hasFeature(`offer_${region}`) ? 'Offer available' : '';
}
