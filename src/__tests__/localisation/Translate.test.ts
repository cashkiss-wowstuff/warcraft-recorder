jest.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: jest.fn(() => ''),
    getPath: jest.fn(() => ''),
  },
  screen: {
    getPrimaryDisplay: jest.fn(() => ({})),
    getAllDisplays: jest.fn(() => []),
  },
}));

jest.mock('uiohook-napi', () => ({
  EventType: {},
  uIOhook: {
    on: jest.fn(),
    off: jest.fn(),
    once: jest.fn(),
  },
}));

jest.mock('check-disk-space', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('config/ConfigService', () => ({
  __esModule: true,
  default: {
    getInstance: jest.fn(),
  },
}));

jest.mock('../../main/main', () => ({
  send: jest.fn(),
}));

jest.mock('../../main/Recorder', () => ({
  __esModule: true,
  default: {
    getInstance: jest.fn(),
  },
}));

jest.mock('renderer/rendererutils', () => ({
  getPlayerName: jest.fn(),
  getPlayerSpecID: jest.fn(),
  secToMmSs: jest.fn(),
}));

jest.mock('archiver', () => ({
  ZipArchive: jest.fn(),
}));

import { Flavour, Metadata } from '../../main/types';
import { convertKoreanVideoCategory } from '../../main/util';
import { VideoCategory } from '../../types/VideoCategory';
import {
  getLocaleCategoryLabel,
  getLocalePhrase,
} from '../../localisation/translations';
import { Language, Phrase, Translations } from '../../localisation/phrases';
import EnglishTranslations from '../../localisation/english';
import KoreanTranslations from '../../localisation/korean';
import GermanTranslations from '../../localisation/german';
import ChineseSimplifiedTranslations from '../../localisation/chineseSimplified';
import FrenchTranslations from '../../localisation/french';
import SpanishTranslations from '../../localisation/spanish';
import RussianTranslations from '../../localisation/russian';
import PortugueseBrazilTranslations from '../../localisation/portugueseBrazil';
import ItalianTranslations from '../../localisation/italian';

const translationsByLanguage: Record<Language, Translations> = {
  [Language.ENGLISH]: EnglishTranslations,
  [Language.KOREAN]: KoreanTranslations,
  [Language.GERMAN]: GermanTranslations,
  [Language.CHINESE_SIMPLIFIED]: ChineseSimplifiedTranslations,
  [Language.FRENCH]: FrenchTranslations,
  [Language.SPANISH]: SpanishTranslations,
  [Language.RUSSIAN]: RussianTranslations,
  [Language.PORTUGUESE_BRAZIL]: PortugueseBrazilTranslations,
  [Language.ITALIAN]: ItalianTranslations,
};

const phrases = Object.values(Phrase).filter(
  (phrase): phrase is Phrase => typeof phrase === 'number',
);

const nonEnglishLanguages = Object.values(Language).filter(
  (language) => language !== Language.ENGLISH,
);

const createRaidMetadata = (): Metadata => ({
  category: VideoCategory.Raids,
  zoneID: 0,
  zoneName: 'Unknown Raid',
  flavour: Flavour.Retail,
  encounterID: 2922,
  encounterName: 'Queen Ansurek',
  difficultyID: 16,
  difficulty: 'M',
  duration: 307,
  result: false,
  player: {
    _GUID: 'Player-3674-0ACE9152',
    _teamID: 0,
    _specID: 264,
    _name: 'Alextides',
    _realm: 'TwistingNether',
  },
  deaths: [],
  overrun: 0,
  combatants: [],
  start: 1734031729000,
  uniqueHash: 'f0f733f2b4b26d074f0682125f7826f0',
});

describe('getLocalePhrase', () => {
  it('returns the exact English phrase', () => {
    expect(getLocalePhrase(Language.ENGLISH, Phrase.NoVideosSaved)).toBe(
      'You have no videos saved for this category',
    );
  });

  it('returns the exact Korean phrase', () => {
    expect(getLocalePhrase(Language.KOREAN, Phrase.NoVideosSaved)).toBe(
      '이 카테고리에 저장된 동영상이 없습니다.',
    );
  });
});

describe('getLocaleCategoryLabel', () => {
  it('returns the exact English raids label', () => {
    expect(getLocaleCategoryLabel(Language.ENGLISH, VideoCategory.Raids)).toBe(
      'Raids',
    );
  });

  it('returns the exact Korean raids label', () => {
    expect(getLocaleCategoryLabel(Language.KOREAN, VideoCategory.Raids)).toBe(
      '레이드',
    );
  });
});

describe('convertKoreanVideoCategory', () => {
  it.each([
    ['연습전투', VideoCategory.Skirmish],
    ['1인전', VideoCategory.SoloShuffle],
    ['쐐기+', VideoCategory.MythicPlus],
    ['레이드', VideoCategory.Raids],
    ['전장', VideoCategory.Battlegrounds],
    ['클립', VideoCategory.Clips],
  ])('converts legacy Korean category %s to %s', (korean, expected) => {
    const metadata = Object.assign(createRaidMetadata(), {
      category: korean,
    });

    convertKoreanVideoCategory(metadata);

    expect(metadata.category).toBe(expected);
  });

  it.each([
    ['연습전투', VideoCategory.Skirmish],
    ['1인전', VideoCategory.SoloShuffle],
    ['쐐기+', VideoCategory.MythicPlus],
    ['레이드', VideoCategory.Raids],
    ['전장', VideoCategory.Battlegrounds],
    ['클립', VideoCategory.Clips],
  ])('converts legacy Korean parent category %s to %s', (korean, expected) => {
    const metadata = Object.assign(createRaidMetadata(), {
      parentCategory: korean,
    });

    convertKoreanVideoCategory(metadata);

    expect(metadata.parentCategory).toBe(expected);
    expect(metadata.category).toBe(VideoCategory.Raids);
  });

  it('converts category and parent category independently in one metadata object', () => {
    const metadata = Object.assign(createRaidMetadata(), {
      category: '레이드',
      parentCategory: '쐐기+',
    });

    convertKoreanVideoCategory(metadata);

    expect(metadata.category).toBe(VideoCategory.Raids);
    expect(metadata.parentCategory).toBe(VideoCategory.MythicPlus);
  });

  it('leaves non-Korean category and parent category unchanged', () => {
    const metadata = Object.assign(createRaidMetadata(), {
      category: VideoCategory.MythicPlus,
      parentCategory: VideoCategory.Clips,
    });

    convertKoreanVideoCategory(metadata);

    expect(metadata.category).toBe(VideoCategory.MythicPlus);
    expect(metadata.parentCategory).toBe(VideoCategory.Clips);
  });
});

test('Every language resolves every phrase to non-empty text via translation or English fallback', () => {
  Object.values(Language).forEach((lang) => {
    phrases.forEach((phrase) => {
      const text = getLocalePhrase(lang, phrase);
      expect({ lang, phrase: Phrase[phrase], ok: !!text?.trim() }).toEqual({
        lang,
        phrase: Phrase[phrase],
        ok: true,
      });
    });
  });
});

describe.each(nonEnglishLanguages)('%s phrases', (language) => {
  it('returns genuine translations for supplied keys', () => {
    const supplied = translationsByLanguage[language];

    phrases.forEach((phrase) => {
      const suppliedText = supplied[phrase];
      if (suppliedText !== undefined) {
        expect(getLocalePhrase(language, phrase)).toBe(suppliedText);
      }
    });
  });

  it('falls back to the real English phrase for keys it does not supply', () => {
    const supplied = translationsByLanguage[language];

    phrases.forEach((phrase) => {
      if (supplied[phrase] === undefined) {
        expect(getLocalePhrase(language, phrase)).toBe(
          translationsByLanguage[Language.ENGLISH][phrase],
        );
      }
    });
  });
});
