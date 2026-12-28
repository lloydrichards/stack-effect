type Umami = {
  readonly track: (
    eventName: string,
    eventData?: Record<string, string | number | boolean>,
  ) => void;
};

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Augmenting Window requires declaration merging.
  interface Window {
    umami?: Umami;
  }
}

export const trackEvent = (
  eventName: string,
  eventData?: Record<string, string | number | boolean>,
) => {
  window.umami?.track(eventName, eventData);
};
