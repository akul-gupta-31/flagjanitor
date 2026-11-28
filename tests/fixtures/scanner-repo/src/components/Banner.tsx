import { useFlag } from "../lib/flags";

export function HolidayBanner() {
  const show = useFlag("holiday_banner_2025");
  return show ? <div role="banner">Happy holidays!</div> : null;
}

export function PromoBanner({ campaign }: { campaign: string }) {
  // Runtime-built key: the scanner cannot know which flag this is.
  const show = useFlag(`promo_${campaign}`);
  return show ? <div>Promo</div> : null;
}
