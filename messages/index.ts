/**
 * Locale message loader.
 *
 * Each locale folder is split by purpose so translators and content editors
 * can work on one area at a time:
 *   ui.json          – interface text (one top-level key per screen/area)
 *   dimensions.json  – Element dimensions & confidence wording
 *   questions.json   – diagnostic questions
 *   pathways.json    – pathway clusters
 *   experiments.json – micro-experiments
 *   coaching.json    – mindset reframes
 *   regions.json     – optional regional layer text
 *   market.json      – Market Pulse & Future Outlook text
 *   learningMethods.json – ways to learn and explore, in five categories
 */
export async function loadMessages(locale: string) {
  const [ui, dimensions, questions, pathways, experiments, coaching, regions, market, learningMethods] = await Promise.all([
    import(`./${locale}/ui.json`),
    import(`./${locale}/dimensions.json`),
    import(`./${locale}/questions.json`),
    import(`./${locale}/pathways.json`),
    import(`./${locale}/experiments.json`),
    import(`./${locale}/coaching.json`),
    import(`./${locale}/regions.json`),
    import(`./${locale}/market.json`),
    import(`./${locale}/learningMethods.json`),
  ]);
  return {
    ...ui.default,
    dimensions: dimensions.default,
    questions: questions.default,
    pathways: pathways.default,
    experiments: experiments.default,
    coaching: coaching.default,
    regions: regions.default,
    market: market.default,
    learningMethods: learningMethods.default,
  };
}
