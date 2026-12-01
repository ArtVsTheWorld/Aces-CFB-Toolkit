export function teamBackgroundColor(record, suffix = '') {
  if (!record) return null;
  try {
    const rgb = ['R', 'G', 'B'].map(channel => record[`TEAM_BACKGROUNDCOLOR${channel}${suffix}`]);
    return rgb.every(value => Number.isInteger(value) && value >= 0 && value <= 255)
      ? '#' + rgb.map(value => value.toString(16).padStart(2, '0')).join('')
      : null;
  } catch {
    return null;
  }
}
