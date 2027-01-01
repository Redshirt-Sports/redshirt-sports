/** "Richmond, VA", or "" when neither is known. */
export const placeOf = (school: {
  city: string | null;
  state: string | null;
}) => [school.city, school.state].filter(Boolean).join(", ");

export const plural = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
