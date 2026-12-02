// The 2026 FBS sample shows distinct kicker and punter distributions.
// Keep every decade drawable when numbers in the common ranges are taken.
const decadeWeights = {
  K: [1, 5, 8, 20, 14, 1, 0.5, 0.5, 5, 45],
  P: [1, 5, 6, 23, 15, 1, 1, 1, 7, 40]
};

export function pickSpecialistNumber(position, available, random) {
  if (available.length < 2) return available[0];
  const buckets = decadeWeights[position].map((weight, decade) => ({
    weight,
    numbers: available.filter(number => Math.floor(number / 10) === decade)
  })).filter(bucket => bucket.numbers.length);
  let roll = random() * buckets.reduce((total, bucket) => total + bucket.weight, 0);
  const selected = buckets.find(bucket => (roll -= bucket.weight) < 0) ?? buckets.at(-1);
  return selected.numbers[Math.floor(random() * selected.numbers.length)];
}
