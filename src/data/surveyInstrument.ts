export type StudentClass =
  | 'Kelas 1'
  | 'Kelas 2'
  | 'Kelas 3'
  | 'Kelas 4'
  | 'Kelas 5'
  | 'Kelas 6';

export type RelationshipType = 'Ayah' | 'Ibu' | 'Wali murid';

export type OverallSatisfactionType =
  | 'Sangat Puas'
  | 'Puas'
  | 'Cukup Puas'
  | 'Kurang Puas'
  | 'Tidak Puas';

export type RecommendType = 'Ya' | 'Ragu-ragu' | 'Tidak';

export type ScoreKey =
  | 'q1' | 'q2' | 'q3' | 'q4' | 'q5'
  | 'q6' | 'q7' | 'q8' | 'q9' | 'q10'
  | 'q11' | 'q12' | 'q13' | 'q14' | 'q15'
  | 'q16' | 'q17' | 'q18' | 'q19' | 'q20'
  | 'q21' | 'q22' | 'q23' | 'q24' | 'q25';

export type ScoresMap = Record<ScoreKey, number>;

export interface OpenQuestionsMap {
  strengths: string;
  improvements: string;
  expectations: string;
  suggestions: string;
}

export interface SurveyResponseRecord {
  id: string;
  respondentName: string;
  studentClass: StudentClass;
  relationship: RelationshipType;
  scores: ScoresMap;
  totalScore: number;
  maxScore: number;
  openQuestions: OpenQuestionsMap;
  overallSatisfaction: OverallSatisfactionType;
  wouldRecommend: RecommendType;
  createdAt: Date | null;
}

export type FollowUpStatus = 'Direncanakan' | 'Berjalan' | 'Selesai';

export interface FollowUpPlanRecord {
  id: string;
  aspect: string;
  actionPlan: string;
  pic: string;
  timeline: string;
  status: FollowUpStatus;
  orderIndex: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export const SCHOOL_INFO = {
  government: 'PEMERINTAH KABUPATEN LUWU UTARA',
  name: 'UPT SD NEGERI 029 BENTENNA',
  shortName: 'UPT SD Negeri 029 Bentenna',
  address: 'Desa Baebunta, Kecamatan Baebunta, Kabupaten Luwu Utara',
  title: 'INSTRUMEN SURVEI KEPUASAN ORANG TUA/WALI MURID TERHADAP LAYANAN SEKOLAH TAHUN 2026',
  dateLabel: 'Bentenna, Desember 2026',
  principalTitle: 'Kepala UPT SD Negeri 029 Bentenna',
  adminEmail: 'uptsdnegeribentenna@gmail.com',
  pdfPath: '/assets/aistudio/Survei_Kepuasan_Orang_Tua_UPT_SD_Negeri_029_Bentenna_2026__1__2492575e.pdf',
  logoPath: '/assets/aistudio/logo_Sekolah_UPT_SD_Negeri_029_Bentenna2_1ee8878c.png',
};

export const INTRO_PARAGRAPHS = [
  'Yth. Bapak/Ibu Orang Tua/Wali Murid,',
  'Dalam rangka meningkatkan kualitas pelayanan pendidikan di UPT SD Negeri 029 Bentenna, kami melaksanakan Survei Kepuasan Orang Tua/Wali Murid Tahun 2026. Survei ini bertujuan memperoleh penilaian, masukan, dan saran terhadap pelayanan sekolah, pelaksanaan pembelajaran, komunikasi, sarana prasarana, serta pembinaan peserta didik.',
  'Kami mengharapkan Bapak/Ibu mengisi kuesioner ini secara jujur dan objektif sesuai pengalaman. Jawaban akan digunakan sebagai bahan evaluasi dan perbaikan mutu layanan sekolah. Identitas responden tidak wajib dicantumkan. Terima kasih atas partisipasi dan kerja sama Bapak/Ibu.',
];

export const STUDENT_CLASSES: StudentClass[] = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
];

export const RELATIONSHIPS: RelationshipType[] = ['Ayah', 'Ibu', 'Wali murid'];

export const SCORE_SCALE: { value: number; label: OverallSatisfactionType; shortLabel: string }[] = [
  { value: 5, label: 'Sangat Puas', shortLabel: 'Sangat Puas' },
  { value: 4, label: 'Puas', shortLabel: 'Puas' },
  { value: 3, label: 'Cukup Puas', shortLabel: 'Cukup Puas' },
  { value: 2, label: 'Kurang Puas', shortLabel: 'Kurang Puas' },
  { value: 1, label: 'Tidak Puas', shortLabel: 'Tidak Puas' },
];

export interface SurveyStatement {
  number: number;
  key: ScoreKey;
  text: string;
}

export interface SurveySection {
  id: number;
  title: string;
  shortTitle: string;
  statements: SurveyStatement[];
}

export const SURVEY_SECTIONS: SurveySection[] = [
  {
    id: 1,
    title: '1. Pelayanan dan Manajemen Sekolah',
    shortTitle: 'Manajemen Sekolah',
    statements: [
      {
        number: 1,
        key: 'q1',
        text: 'Sekolah memberikan pelayanan administrasi dengan baik dan ramah.',
      },
      {
        number: 2,
        key: 'q2',
        text: 'Kepala sekolah memberikan pelayanan dan perhatian terhadap kebutuhan orang tua/wali murid.',
      },
      {
        number: 3,
        key: 'q3',
        text: 'Informasi mengenai kegiatan dan kebijakan sekolah disampaikan dengan jelas.',
      },
      {
        number: 4,
        key: 'q4',
        text: 'Sekolah memberikan pelayanan secara adil tanpa membeda-bedakan peserta didik.',
      },
      {
        number: 5,
        key: 'q5',
        text: 'Sekolah terbuka terhadap kritik, saran, dan masukan dari orang tua.',
      },
    ],
  },
  {
    id: 2,
    title: '2. Pelayanan Pembelajaran dan Guru',
    shortTitle: 'Pembelajaran & Guru',
    statements: [
      {
        number: 6,
        key: 'q6',
        text: 'Guru melaksanakan pembelajaran dengan baik dan teratur.',
      },
      {
        number: 7,
        key: 'q7',
        text: 'Guru menunjukkan sikap ramah, sabar, dan perhatian kepada peserta didik.',
      },
      {
        number: 8,
        key: 'q8',
        text: 'Guru memberikan kesempatan kepada peserta didik untuk aktif bertanya dan berpendapat.',
      },
      {
        number: 9,
        key: 'q9',
        text: 'Guru memberikan informasi mengenai perkembangan belajar anak.',
      },
      {
        number: 10,
        key: 'q10',
        text: 'Guru memberikan perhatian terhadap kesulitan belajar yang dialami anak.',
      },
      {
        number: 11,
        key: 'q11',
        text: 'Guru menanamkan nilai kedisiplinan, tanggung jawab, dan karakter positif kepada peserta didik.',
      },
    ],
  },
  {
    id: 3,
    title: '3. Komunikasi dan Kerja Sama dengan Orang Tua',
    shortTitle: 'Komunikasi',
    statements: [
      {
        number: 12,
        key: 'q12',
        text: 'Sekolah menjalin komunikasi yang baik dengan orang tua/wali murid.',
      },
      {
        number: 13,
        key: 'q13',
        text: 'Guru mudah dihubungi ketika orang tua membutuhkan informasi terkait anak.',
      },
      {
        number: 14,
        key: 'q14',
        text: 'Sekolah melibatkan orang tua dalam kegiatan atau program sekolah.',
      },
      {
        number: 15,
        key: 'q15',
        text: 'Sekolah memberikan informasi apabila terdapat permasalahan yang berkaitan dengan peserta didik.',
      },
    ],
  },
  {
    id: 4,
    title: '4. Sarana, Prasarana, dan Lingkungan Sekolah',
    shortTitle: 'Sarana & Lingkungan',
    statements: [
      {
        number: 16,
        key: 'q16',
        text: 'Ruang kelas dan fasilitas pembelajaran cukup memadai.',
      },
      {
        number: 17,
        key: 'q17',
        text: 'Lingkungan sekolah bersih, sehat, dan nyaman.',
      },
      {
        number: 18,
        key: 'q18',
        text: 'Fasilitas sanitasi dan toilet sekolah terjaga kebersihannya.',
      },
      {
        number: 19,
        key: 'q19',
        text: 'Sekolah memiliki lingkungan yang aman dan mendukung kegiatan belajar.',
      },
      {
        number: 20,
        key: 'q20',
        text: 'Sarana dan prasarana sekolah dimanfaatkan dengan baik untuk mendukung pembelajaran.',
      },
    ],
  },
  {
    id: 5,
    title: '5. Pembinaan Karakter dan Pelayanan Peserta Didik',
    shortTitle: 'Pembinaan Karakter',
    statements: [
      {
        number: 21,
        key: 'q21',
        text: 'Sekolah membiasakan peserta didik untuk bersikap disiplin dan bertanggung jawab.',
      },
      {
        number: 22,
        key: 'q22',
        text: 'Sekolah menanamkan nilai sopan santun dan saling menghargai.',
      },
      {
        number: 23,
        key: 'q23',
        text: 'Sekolah memberikan perhatian terhadap keamanan dan kenyamanan peserta didik.',
      },
      {
        number: 24,
        key: 'q24',
        text: 'Sekolah memberikan kesempatan kepada peserta didik untuk mengembangkan bakat dan minat.',
      },
      {
        number: 25,
        key: 'q25',
        text: 'Sekolah berupaya menciptakan suasana belajar yang menyenangkan dan inklusif.',
      },
    ],
  },
];

export const ALL_STATEMENTS: SurveyStatement[] = SURVEY_SECTIONS.flatMap(
  (section) => section.statements
);

export const OPEN_QUESTIONS: {
  key: keyof OpenQuestionsMap;
  number: number;
  label: string;
  placeholder: string;
}[] = [
  {
    key: 'strengths',
    number: 1,
    label: 'Menurut Bapak/Ibu, apa kelebihan atau hal positif dari pelayanan UPT SD Negeri 029 Bentenna?',
    placeholder: 'Tuliskan hal positif atau kelebihan yang Bapak/Ibu rasakan...',
  },
  {
    key: 'improvements',
    number: 2,
    label: 'Hal apa yang menurut Bapak/Ibu masih perlu diperbaiki atau ditingkatkan oleh sekolah?',
    placeholder: 'Tuliskan aspek layanan yang menurut Bapak/Ibu perlu ditingkatkan...',
  },
  {
    key: 'expectations',
    number: 3,
    label: 'Apa harapan Bapak/Ibu terhadap pelayanan dan kualitas pendidikan di UPT SD Negeri 029 Bentenna pada tahun mendatang?',
    placeholder: 'Tuliskan harapan Bapak/Ibu untuk tahun mendatang...',
  },
  {
    key: 'suggestions',
    number: 4,
    label: 'Apakah Bapak/Ibu memiliki saran atau masukan lainnya untuk kemajuan sekolah?',
    placeholder: 'Tuliskan saran atau masukan tambahan (jika ada)...',
  },
];

export const OVERALL_SATISFACTION_OPTIONS: OverallSatisfactionType[] = [
  'Sangat Puas',
  'Puas',
  'Cukup Puas',
  'Kurang Puas',
  'Tidak Puas',
];

export const RECOMMEND_OPTIONS: RecommendType[] = ['Ya', 'Ragu-ragu', 'Tidak'];

export const INDEX_GUIDELINES: {
  range: string;
  min: number;
  max: number;
  category: OverallSatisfactionType;
}[] = [
  { range: '88–100', min: 88, max: 100, category: 'Sangat Puas' },
  { range: '76–87,99', min: 76, max: 87.9999, category: 'Puas' },
  { range: '64–75,99', min: 64, max: 75.9999, category: 'Cukup Puas' },
  { range: '52–63,99', min: 52, max: 63.9999, category: 'Kurang Puas' },
  { range: '20–51,99', min: 20, max: 51.9999, category: 'Tidak Puas' },
];

export function getSatisfactionCategory(indexValue: number): OverallSatisfactionType {
  if (indexValue >= 88) return 'Sangat Puas';
  if (indexValue >= 76) return 'Puas';
  if (indexValue >= 64) return 'Cukup Puas';
  if (indexValue >= 52) return 'Kurang Puas';
  return 'Tidak Puas';
}
