let count = 0;

/** Tells which of two changes began first, whatever order the server answers in */
export const nextChange = () => {
  count += 1;
  return count;
};
