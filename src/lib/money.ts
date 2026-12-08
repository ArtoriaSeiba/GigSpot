const myr = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
});

export function formatMYR(amount: number): string {
  return myr.format(amount);
}
