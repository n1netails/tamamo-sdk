const NANO = 1_000_000_000n;

/** Nanograms (string or bigint) to a GRAM display string, exactly: "2500000000" -> "2.5". */
export function formatGram(nano: string | bigint): string {
  const value = typeof nano === 'bigint' ? nano : BigInt(nano);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / NANO;
  const fraction = (abs % NANO).toString().padStart(9, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** A GRAM decimal string to nanograms, exactly: "2.5" -> 2500000000n. Throws on more than 9 decimals. */
export function toNanograms(gram: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,9}))?$/.exec(gram.trim());
  if (!match) {
    throw new Error(`Not a GRAM amount: ${gram}`);
  }
  return BigInt(match[1]) * NANO + BigInt((match[2] ?? '').padEnd(9, '0'));
}
