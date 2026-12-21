import React from 'react';
import type {Language} from '../types/rasano';

/* ---------- Bespoke Yalda SVG Illustrations ---------- */

export const YaldaWatermelon: React.FC<{size?: number; className?: string}> = ({
  size = 40,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Outer emerald striped rind arc */}
    <path
      d="M8 24C12.5 43.5 29.8 56 49.5 52.5C53 51.8 56.2 50.4 59 48.4L34 14L8 24Z"
      fill="#15803d"
    />
    <path
      d="M11.8 26.8C15.8 42.8 30.2 52.8 46.8 50.1C49.7 49.6 52.4 48.5 54.8 46.9L34 18.2L11.8 26.8Z"
      fill="#dcfce7"
    />
    {/* Juicy ruby flesh */}
    <path
      d="M15.2 28.4C18.8 41.2 30.6 49.2 44.3 47C46.7 46.6 49 45.7 51 44.4L34 21L15.2 28.4Z"
      fill="#e11d48"
    />
    <path
      d="M19 30.2C22 39.2 30.7 45.2 41 43.6L34 23.6L19 30.2Z"
      fill="#fb7185"
      fillOpacity="0.28"
    />
    {/* Seeds */}
    <ellipse cx="29" cy="33" rx="1.6" ry="2.6" transform="rotate(-18 29 33)" fill="#1f2937" />
    <ellipse cx="36" cy="31" rx="1.6" ry="2.6" transform="rotate(14 36 31)" fill="#1f2937" />
    <ellipse cx="33" cy="39" rx="1.6" ry="2.6" transform="rotate(-6 33 39)" fill="#1f2937" />
    <ellipse cx="41" cy="38" rx="1.6" ry="2.6" transform="rotate(24 41 38)" fill="#1f2937" />
    <ellipse cx="24.5" cy="36.5" rx="1.4" ry="2.3" transform="rotate(-30 24.5 36.5)" fill="#1f2937" />
  </svg>
);

export const YaldaPomegranate: React.FC<{size?: number; className?: string}> = ({
  size = 40,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Crown / Calyx */}
    <path
      d="M25 16L22 8L29 12L32 7L35 12L42 8L39 16H25Z"
      fill="#be123c"
    />
    {/* Body */}
    <path
      d="M32 14C20 14 11 23.2 11 35C11 47.4 20.4 56 32 56C43.6 56 53 47.4 53 35C53 23.2 44 14 32 14Z"
      fill="#be123c"
    />
    {/* Soft specular highlight */}
    <ellipse cx="22.5" cy="27" rx="5.5" ry="9" transform="rotate(-22 22.5 27)" fill="#fb7185" fillOpacity="0.28" />
    {/* Open jewel window showing ruby arils */}
    <path
      d="M34 29C39.5 28.5 45.5 32.5 46.5 38.5C47.5 44.5 42.5 50 36 49.5C30.5 49 27 44 27.5 38.2C28 33 30.2 29.4 34 29Z"
      fill="#fef2f2"
    />
    <path
      d="M34.5 31C39 30.6 43.8 33.8 44.6 38.5C45.3 43.2 41.3 47.7 36.2 47.3C31.8 47 29.1 43 29.5 38.4C29.9 34.1 31.6 31.3 34.5 31Z"
      fill="#9f1239"
    />
    {/* Ruby pomegranate seeds */}
    <circle cx="34.5" cy="36" r="2.1" fill="#f43f5e" />
    <circle cx="39.5" cy="36.2" r="2.2" fill="#e11d48" />
    <circle cx="33.2" cy="40.8" r="2.1" fill="#e11d48" />
    <circle cx="38" cy="41.2" r="2.3" fill="#fb7185" />
    <circle cx="41.8" cy="40.2" r="1.9" fill="#f43f5e" />
    <circle cx="36" cy="44.8" r="1.9" fill="#f43f5e" />
  </svg>
);

export const YaldaLanternStar: React.FC<{size?: number; className?: string}> = ({
  size = 24,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M16 3L18.8 11.4L27.5 11.4L20.4 16.5L23.1 25L16 19.8L8.9 25L11.6 16.5L4.5 11.4L13.2 11.4L16 3Z"
      fill="#f59e0b"
      fillOpacity="0.9"
    />
    <circle cx="16" cy="15.5" r="3" fill="#fef3c7" />
  </svg>
);

/* ---------- Offline Hafez Yalda Divan & Greeting Presets ---------- */

export interface YaldaHafezPoem {
  id: string;
  coupletFa: string;
  meaningFa: string;
  meaningEn: string;
}

export const YALDA_HAFEZ_POEMS: YaldaHafezPoem[] = [
  {
    id: 'h1',
    coupletFa: 'شب تاریک و بیم موج و گردابی چنین هایل / کجا دانند حال ما سبکباران ساحل‌ها',
    meaningFa: 'روشنایی در راه است؛ با صبر و هم‌دلی از سختی‌ها عبور می‌کنید و آرامش به جمع شما می‌رسد.',
    meaningEn: 'Dawn follows the longest night; patience and togetherness carry you safely through challenges.',
  },
  {
    id: 'h2',
    coupletFa: 'یوسف گمگشته بازآید به کنعان غم مخور / کلبه احزان شود روزی گلستان غم مخور',
    meaningFa: 'خبر خوشی در پیش است؛ نگرانی‌ها برطرف می‌شود و روزگار به کام و شیرینی می‌گردد.',
    meaningEn: 'Good news is on the way; worries fade and joyful days bloom again.',
  },
  {
    id: 'h3',
    coupletFa: 'درخت دوستی بنشان که کام دل به بار آرد / نهال دشمنی برکن که رنج بی‌شمار آرد',
    meaningFa: 'امشب زمان مهربانی، پیوند تازه با دوستان و گشودن گره‌های قدیمی با لبخند است.',
    meaningEn: 'Plant the tree of friendship tonight—kindness and connection bring lasting joy.',
  },
  {
    id: 'h4',
    coupletFa: 'ستاره‌ای بدرخشید و ماه مجلس شد / دل رمیده ما را رفیق و مونس شد',
    meaningFa: 'بخت و اقبال با شما همراه است؛ نیت شما به زیبایی و گشایش گره می‌خورد.',
    meaningEn: 'A bright star rises over your gathering; your wish aligns with good fortune.',
  },
  {
    id: 'h5',
    coupletFa: 'صحبت حکام ظلمت شب یلداست / نور ز خورشید جوی بو که برآید',
    meaningFa: 'به امید و نور درونی تکیه کنید؛ با طلوع فردا مسیر روشن‌تر و پرانرژی‌تر خواهد بود.',
    meaningEn: 'Even the longest Yalda night gives way to sunrise; trust in clarity and fresh beginnings.',
  },
  {
    id: 'h6',
    coupletFa: 'بیا تا گل برافشانیم و می در ساغر اندازیم / فلک را سقف بشکافیم و طرحی نو دراندازیم',
    meaningFa: 'وقت نوآوری و آغاز کارهای تازه است؛ گام بعدی شما با موفقیت همراه می‌شود.',
    meaningEn: 'Time for a bold new plan—fresh energy brings bright momentum to your next step.',
  },
];

export interface YaldaGreetingPreset {
  id: string;
  labelFa: string;
  labelEn: string;
  textFa: string;
  textEn: string;
}

export const YALDA_GREETINGS: YaldaGreetingPreset[] = [
  {
    id: 'yg1',
    labelFa: 'تبریک صمیمی یلدا',
    labelEn: 'Warm Yalda Wish',
    textFa: '🍉 شب یلدا مبارک! یک دقیقه طولانی‌تر کنار هم، پر از شادی، انار و لبخند.',
    textEn: '🍉 Happy Yalda Night! Wishing you warmth, sweet pomegranate memories, and joy together.',
  },
  {
    id: 'yg2',
    labelFa: 'دعوت دورهمی یلدایی',
    labelEn: 'Yalda Gathering Invite',
    textFa: '🕯️ امشب دورهمی شب یلدا برقراره؛ با هندونه، انار و فال حافظ منتظرتونیم!',
    textEn: '🕯️ Join our Yalda Night gathering tonight with watermelon, pomegranate, and Hafez poetry!',
  },
  {
    id: 'yg3',
    labelFa: 'پیام کوتاه یلدایی',
    labelEn: 'Short Yalda Note',
    textFa: '❄️ عمرتان به بلندای یلدا، دلتان گرم و لحظه‌هایتان شیرین باد.',
    textEn: '❄️ May your happiness last as long as Yalda Night and your heart stay bright.',
  },
  {
    id: 'yg4',
    labelFa: 'ارسال هدیه / تخفیف یلدا',
    labelEn: 'Yalda Gift / Offer',
    textFa: '✨ به مناسبت شب یلدا یک هدیه ویژه برای شما آماده کردیم. یلداتون پرنور و مبارک!',
    textEn: '✨ Celebrating Yalda Night with a special seasonal gift for you. Happy Yalda!',
  },
];

export function formatHafezMessage(poem: YaldaHafezPoem, lang: Language): string {
  if (lang === 'fa') {
    return `📖 فال حافظ شب یلدا:\n«${poem.coupletFa}»\n\n✨ تفسیر: ${poem.meaningFa}`;
  }
  return `📖 Yalda Hafez Omen:\n"${poem.coupletFa}"\n\n✨ Meaning: ${poem.meaningEn}`;
}
