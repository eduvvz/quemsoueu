/** The splash stays up until the fonts load; a font error must not keep the app closed. */
export function shouldHideSplash(fontsLoaded: boolean, fontError: Error | null) {
  return fontsLoaded || fontError !== null;
}
