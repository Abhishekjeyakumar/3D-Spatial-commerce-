export function formatPrice(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDimensions(width: number, height: number, depth: number): string {
  const toCm = (meters: number) => Math.round(meters * 100);
  return `${width.toFixed(2)} × ${height.toFixed(2)} × ${depth.toFixed(2)} m (${toCm(width)} × ${toCm(height)} × ${toCm(depth)} cm)`;
}
