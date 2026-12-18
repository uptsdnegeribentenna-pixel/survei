import { doc, getDoc } from 'firebase/firestore';
import { INTRO_PARAGRAPHS, SCHOOL_INFO } from '../data/surveyInstrument';
import { db } from './firebase';

export interface SurveySettingsData {
  shortSubtitle: string;
  introText: string;
  dateLabel: string;
  principalTitle: string;
  principalName: string;
  principalNip: string;
}

export const DEFAULT_SURVEY_SETTINGS: SurveySettingsData = {
  shortSubtitle:
    'Mohon isi penilaian secara jujur dan objektif untuk perbaikan mutu layanan sekolah. Identitas nama tidak wajib dicantumkan.',
  introText: INTRO_PARAGRAPHS.join('\n\n'),
  dateLabel: SCHOOL_INFO.dateLabel,
  principalTitle: SCHOOL_INFO.principalTitle,
  principalName: '',
  principalNip: '',
};

export async function fetchSurveySettings(): Promise<SurveySettingsData> {
  try {
    const snap = await getDoc(doc(db, 'survey_settings', 'default'));
    if (!snap.exists()) {
      return DEFAULT_SURVEY_SETTINGS;
    }
    const raw = snap.data();
    return {
      shortSubtitle:
        typeof raw.shortSubtitle === 'string' && raw.shortSubtitle.trim()
          ? raw.shortSubtitle
          : DEFAULT_SURVEY_SETTINGS.shortSubtitle,
      introText:
        typeof raw.introText === 'string' && raw.introText.trim()
          ? raw.introText
          : DEFAULT_SURVEY_SETTINGS.introText,
      dateLabel:
        typeof raw.dateLabel === 'string' && raw.dateLabel.trim()
          ? raw.dateLabel
          : DEFAULT_SURVEY_SETTINGS.dateLabel,
      principalTitle:
        typeof raw.principalTitle === 'string' && raw.principalTitle.trim()
          ? raw.principalTitle
          : DEFAULT_SURVEY_SETTINGS.principalTitle,
      principalName: typeof raw.principalName === 'string' ? raw.principalName : '',
      principalNip: typeof raw.principalNip === 'string' ? raw.principalNip : '',
    };
  } catch {
    return DEFAULT_SURVEY_SETTINGS;
  }
}
