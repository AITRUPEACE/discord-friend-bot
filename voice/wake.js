// No fuzzy names, bare "Alan", mid-sentence mentions or open follow-up window.
export function addressedQuestion(transcript) {
  const match = transcript.trim().match(/^(?:hey[,!?.\s]+)?(?:alan|alin|allen|allan)[ -]?bott?(?=[,!.?:\s]|$)[,!.?:\s]+(.+)$/i);
  const question = match?.[1].trim();
  return question && /[\p{L}\p{N}]/u.test(question) ? question : null;
}
