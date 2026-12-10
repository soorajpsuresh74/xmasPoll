// Pure helpers built on Web Crypto only, so they run in Workers and in Node.

/** Uniform random int in [0, n) (rejection sampling, no modulo bias). */
export function randInt(n) {
  const buf = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % n);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % n;
}

/**
 * {giver: receiver}: every person gives to exactly one other person and
 * receives from exactly one person; nobody gets themselves.
 */
export function makeAssignment(people) {
  if (people.length < 2) throw new Error("Need at least 2 people");
  let receivers;
  do {
    receivers = [...people];
    for (let i = receivers.length - 1; i > 0; i--) {          // Fisher-Yates
      const j = randInt(i + 1);
      [receivers[i], receivers[j]] = [receivers[j], receivers[i]];
    }
  } while (receivers.some((r, i) => r === people[i]));
  return Object.fromEntries(people.map((g, i) => [g, receivers[i]]));
}

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const unhex = s => new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));

async function derive(pin, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  // 100,000 is the maximum iteration count Workers allows.
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
}

export async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: hex(await derive(pin, salt)) };
}

export async function verifyPin(pin, { salt, hash }) {
  const a = new Uint8Array(await derive(pin, unhex(salt)));
  const b = unhex(hash);
  let diff = a.length ^ b.length;                              // constant-time compare
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i] ?? 0);
  return diff === 0;
}
