/** The server explains a used-up AI allowance. Other failures keep the page's own words. */
export const describeAiError = (
  error: { status: unknown; value: unknown } | null,
  fallback: string
) => {
  const reason = (error?.value as { error?: string } | null | undefined)?.error;
  return error?.status === 429 && reason ? reason : fallback;
};
