const isInitial = (part) => part.replace(/\./g, '').length < 2 || /^([A-Za-z]\.)+[A-Za-z]?$/.test(part);

/**
 * The name to call someone by. Initials come first in many names here ("V Akhil", "N Varun Kumar", "K.V. Rao"),
 * so it is the first word that is more than an initial; a name that is only initials is kept whole.
 */
export function firstName(name) {
  const full = String(name || '').trim();
  return full.split(/\s+/).find((part) => !isInitial(part)) || full;
}
