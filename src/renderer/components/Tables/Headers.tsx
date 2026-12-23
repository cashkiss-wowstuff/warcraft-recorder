import type { ReactNode } from 'react';
import { getLocalePhrase } from 'localisation/translations';
import { Language, Phrase } from 'localisation/phrases';

const HeaderLabel = ({ children }: { children: ReactNode }) => (
  <span className="block truncate">{children}</span>
);

export const EncounterHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.TableHeaderEncounter)}
  </HeaderLabel>
);

export const ResultHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.TableHeaderResult)}
  </HeaderLabel>
);

export const PullHeader = (language: Language) => (
  <HeaderLabel>{getLocalePhrase(language, Phrase.TableHeaderPull)}</HeaderLabel>
);

export const DifficultyHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.TableHeaderDifficulty)}
  </HeaderLabel>
);

export const DurationHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.TableHeaderDuration)}
  </HeaderLabel>
);

export const DateHeader = (language: Language) => (
  <HeaderLabel>{getLocalePhrase(language, Phrase.TableHeaderDate)}</HeaderLabel>
);

export const ClippedAtHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.ClippedAtLabel)}
  </HeaderLabel>
);

export const ViewpointsHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.TableHeaderViewpoints)}
  </HeaderLabel>
);

export const MapHeader = (language: Language) => (
  <HeaderLabel>{getLocalePhrase(language, Phrase.TableHeaderMap)}</HeaderLabel>
);

export const LevelHeader = (language: Language) => (
  <HeaderLabel>
    {getLocalePhrase(language, Phrase.TableHeaderDifficulty)}
  </HeaderLabel>
);

export const AffixesHeader = () => <HeaderLabel>Affixes</HeaderLabel>;

export const TypeHeader = (language: Language) => (
  <HeaderLabel>{getLocalePhrase(language, Phrase.TableHeaderType)}</HeaderLabel>
);

export const ActivityHeader = (language: Language) => (
  <HeaderLabel>{getLocalePhrase(language, Phrase.Activity)}</HeaderLabel>
);

export const DetailsHeader = () => <span className="inline-flex" />;
