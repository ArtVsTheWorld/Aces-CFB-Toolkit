const omitted = '[local path removed]';
const remoteUrl = /^(?!file:)[a-z][a-z\d+.-]+:\/\//i;
const rootedPath = /^(?:file:|[a-z]:[\\/]|[a-z]:(?=[^\s:]+[\\/])|\\\\|\\(?=[^\\\s]+\\)|\/(?=\S)|~[\\/]|\.\.?[\\/])/i;
const pathField = /(?:path(?:name)?|directory|folder|(?:donor|source|input|output|backup|model|report|map)file)$/i;
const relativePath = /^(?:[a-z]:)?[^\r\n\\/:]+(?:[\\/][^\r\n\\/:]+)+$/i;
const driveRelativeFile = /^[a-z]:[^:\r\n]+\.[a-z\d]{1,10}$/i;
const quotedPath = /"([^"\r\n]+)"|'([^'\r\n]+)'/g;
const inlinePath = /(?:\b(?!file:)[a-z][a-z\d+.-]+:\/\/[^\s<>"'()]+)|(?<![^\s=:"'<>;,|()[\]{}])(?:file:[\\/]*|[a-z]:[\\/]+|\\{2,}|\/+(?=\S)|~[\\/]|\.\.?[\\/])(?:[^<>:"|;?*\r\n()[\]{}',]+?\.[a-z\d]{1,10}(?=$|[\s'">),;|:])|[^\s<>"'|;,()[\]{}]+)/gi;
const jsonString = /"(?:[^"\\]|\\.)*"/gs;

function omitTextPath(value, fieldName) {
  if (!/[\\/]|file:|^[a-z]:/i.test(value)) return value;
  const trimmed = value.trim();
  if (rootedPath.test(trimmed) || driveRelativeFile.test(trimmed) || (pathField.test(fieldName) && !remoteUrl.test(trimmed) && relativePath.test(trimmed))) return omitted;
  return value.replace(quotedPath, (match, doubleQuoted, singleQuoted) => {
    const text = (doubleQuoted ?? singleQuoted).trim();
    return rootedPath.test(text) || driveRelativeFile.test(text) ? match[0] + omitted + match[0] : match;
  }).replace(inlinePath, match => remoteUrl.test(match) ? match : omitted);
}

// Audit options and other report cells embed JSON. Replace only the affected strings so
// numbers, formatting, array entries and unrelated options keep their original values.
export function omitLocalReportPaths(value, fieldName = '') {
  if (!/^\s*[\[{]/.test(value) || !/[\\/]|file:|["'][a-z]:/i.test(value)) return omitTextPath(value, fieldName);
  try { JSON.parse(value); }
  catch { return omitTextPath(value, fieldName); }
  let previousString = '';
  let previousEnd = 0;
  let keyCount = 0;
  const keyEnd = /\s*:/y;
  return value.replace(jsonString, (token, offset) => {
    const decoded = JSON.parse(token);
    const key = /^\s*:\s*$/.test(value.slice(previousEnd, offset)) ? previousString : '';
    previousString = decoded;
    previousEnd = offset + token.length;
    const redacted = omitTextPath(decoded, key);
    if (redacted === decoded) return token;
    keyEnd.lastIndex = previousEnd;
    if (keyEnd.test(value)) return JSON.stringify(redacted + ' (' + ++keyCount + ')');
    return JSON.stringify(redacted);
  });
}
