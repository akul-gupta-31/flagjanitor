/**
 * Guided-tour state: whether the optional tour is open and which step it is on.
 * Kept in sessionStorage so it survives navigation between real pages; it holds
 * no application data and is never sent anywhere.
 */
const KEY = "flagjanitor.tour.v1";
const EVENT = "flagjanitor:tour";

export interface TourState {
  active: boolean;
  step: number;
  minimised: boolean;
}

const CLOSED: TourState = { active: false, step: 0, minimised: false };
let cache: { raw: string | null; value: TourState } = { raw: null, value: CLOSED };

function read(): TourState {
  if (typeof window === "undefined") return CLOSED;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(KEY);
  } catch {
    return CLOSED;
  }
  if (raw === cache.raw) return cache.value;
  let value = CLOSED;
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v.active === "boolean" && Number.isInteger(v.step)) value = { active: v.active, step: v.step, minimised: Boolean(v.minimised) };
  } catch {
    value = CLOSED;
  }
  cache = { raw, value };
  return value;
}

function write(next: TourState) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: the tour still works for this page view
  }
  window.dispatchEvent(new Event(EVENT));
}

export const tourSnapshot = read;
export const tourServerSnapshot = () => CLOSED;
export function subscribeTour(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export const startTour = () => write({ active: true, step: 0, minimised: false });
export const goToStep = (step: number) => write({ ...read(), active: true, step, minimised: false });
export const setMinimised = (minimised: boolean) => write({ ...read(), minimised });
export const endTour = () => write(CLOSED);
