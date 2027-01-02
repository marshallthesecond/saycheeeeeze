// The privacy page's words. Here and not in the dictionaries, which every page
// sends to the browser: this is read by one page, on the server.
//
// Each line is something the site does. When that changes, change it here:
// a new sign-in method, another service the data passes through, anything new
// kept about a person.

import type { Locale } from "@/src/lib/i18n/config";

export interface PrivacyText {
  title: string;
  updated: string;
  intro: string;
  sections: { title: string; body: string[] }[];
  /** Before the e-mail address and the Telegram link. */
  contact: string;
}

export const PRIVACY: Record<Locale, PrivacyText> = {
  en: {
    title: "Privacy",
    updated: "2 January 2027",
    intro:
      "saycheeeeeze is the site of a photographer in Tashkent. This page says what the site keeps about you and why. There are no ads here, nobody follows you from site to site, and nothing about you is sold.",
    sections: [
      {
        title: "When you only look around",
        body: [
          "I count visits, to know which pages are useful: the page, the site or app you came from, phone or computer, the language and roughly which city. None of it says who you are. To count you once and not ten times, your network address and browser are turned into a code that can't be read back and that changes every day.",
          "Your browser remembers small things for you, such as the language you chose and how you like the photos laid out.",
        ],
      },
      {
        title: "When you sign in",
        body: [
          "From Google: your name, email address and profile picture.",
          "From Telegram: your name, username, picture and Telegram's number for your account. If you allow messages, I use that only to write to you about your bookings.",
          "Your name is shown beside your comments, and you can change it. Other visitors see nothing else from your account.",
          "Your account also holds which private galleries you saved, your bookings and your comments. I can see who has saved a gallery and when they last opened it.",
        ],
      },
      {
        title: "When you book",
        body: [
          "Your name, phone number or Telegram, and what you tell me about the shoot. I use them to hold the day, get in touch and take the photos. You can book without an account.",
        ],
      },
      {
        title: "When you write",
        body: [
          "A comment is public as soon as you post it. So is a review, unless you choose to keep it between us. You can delete either one yourself.",
        ],
      },
      {
        title: "To keep the site safe",
        body: [
          "When someone books or types a gallery code, their network address is kept in a scrambled form that can't be read back. It stops anyone from guessing codes or sending hundreds of bookings.",
        ],
      },
      {
        title: "Who handles it for me",
        body: [
          "Supabase runs the database and signing in, Vercel runs the site, Bunny stores the photos, and Telegram brings me messages about bookings, comments and reviews. They work outside Uzbekistan and keep this data only to run the site.",
        ],
      },
      {
        title: "Cookies",
        body: [
          "Only the ones the site needs: to keep you signed in, to keep a gallery open for 30 days after you enter its code, to put a new booking on your account, and to remember your language.",
        ],
      },
      {
        title: "Taking it back",
        body: [
          "Delete your account on the account page whenever you like. Your sign-in, saved galleries and comments are gone at once. Bookings stay with me as a record of the work, and I'll delete those too if you ask.",
        ],
      },
    ],
    contact: "Questions, or want a copy of what's kept about you? Write to me:",
  },
  ru: {
    title: "Конфиденциальность",
    updated: "2 января 2027",
    intro:
      "saycheeeeeze — сайт фотографа из Ташкента. Здесь написано, что сайт хранит о вас и зачем. Тут нет рекламы, за вами никто не следит на других сайтах, и ваши данные никому не продаются.",
    sections: [
      {
        title: "Когда вы просто смотрите",
        body: [
          "Я считаю посещения, чтобы знать, какие страницы полезны: страницу, сайт или приложение, откуда вы пришли, телефон это или компьютер, язык и примерно город. Кто вы, из этого не узнать. Чтобы посчитать вас один раз, а не десять, сетевой адрес и браузер превращаются в код, который нельзя прочитать обратно и который меняется каждый день.",
          "Ваш браузер сам помнит мелочи: выбранный язык и то, как вам удобнее смотреть фото.",
        ],
      },
      {
        title: "Когда вы входите",
        body: [
          "От Google: имя, адрес почты и фото профиля.",
          "От Telegram: имя, юзернейм, фото и номер вашего аккаунта внутри Telegram. Если вы разрешите сообщения, я буду писать только о ваших записях.",
          "Имя видно рядом с вашими комментариями, его можно изменить. Больше ничего из аккаунта другие посетители не видят.",
          "В аккаунте также хранятся сохранённые личные галереи, ваши записи и комментарии. Я вижу, кто сохранил галерею и когда открывал её в последний раз.",
        ],
      },
      {
        title: "Когда вы записываетесь на съёмку",
        body: [
          "Имя, телефон или Telegram и то, что вы рассказали о съёмке. Это нужно, чтобы занять день, связаться с вами и снять фото. Записаться можно и без аккаунта.",
        ],
      },
      {
        title: "Когда вы пишете",
        body: [
          "Комментарий виден всем сразу после отправки. Отзыв тоже, если вы не решили оставить его между нами. Удалить и то и другое вы можете сами.",
        ],
      },
      {
        title: "Чтобы сайт был в безопасности",
        body: [
          "Когда кто-то записывается или вводит код галереи, сетевой адрес сохраняется в зашифрованном виде, из которого его нельзя восстановить. Так никто не сможет подбирать коды или отправлять сотни записей.",
        ],
      },
      {
        title: "Кто помогает мне с этим",
        body: [
          "База данных и вход работают на Supabase, сайт на Vercel, фото хранятся в Bunny, а сообщения о записях, комментариях и отзывах приходят мне в Telegram. Эти сервисы находятся за пределами Узбекистана и хранят данные только для работы сайта.",
        ],
      },
      {
        title: "Cookies",
        body: [
          "Только те, без которых сайт не работает: чтобы вы оставались в аккаунте, чтобы галерея была открыта 30 дней после ввода кода, чтобы новая запись попала в ваш аккаунт и чтобы помнить язык.",
        ],
      },
      {
        title: "Как всё удалить",
        body: [
          "Аккаунт можно удалить в любой момент на странице аккаунта. Вход, сохранённые галереи и комментарии исчезнут сразу. Записи на съёмку остаются у меня как история работы, но я удалю и их, если попросите.",
        ],
      },
    ],
    contact: "Есть вопросы или нужна копия ваших данных? Напишите мне:",
  },
  uz: {
    title: "Maxfiylik",
    updated: "2027-yil 2-yanvar",
    intro:
      "saycheeeeeze — Toshkentdagi fotografning sayti. Bu sahifada sayt siz haqingizda nimani va nima uchun saqlashi yozilgan. Bu yerda reklama yo'q, sizni boshqa saytlarda hech kim kuzatmaydi, ma'lumotlaringiz hech kimga sotilmaydi.",
    sections: [
      {
        title: "Shunchaki ko'rayotganingizda",
        body: [
          "Qaysi sahifalar foydali ekanini bilish uchun tashriflarni sanayman: sahifa, siz kelgan sayt yoki ilova, telefon yoki kompyuter, til va taxminan qaysi shahar. Bulardan kimligingizni bilib bo'lmaydi. Sizni o'n marta emas, bir marta sanash uchun tarmoq manzilingiz va brauzeringiz qayta o'qib bo'lmaydigan va har kuni o'zgaradigan kodga aylantiriladi.",
          "Brauzeringiz mayda narsalarni o'zi eslab qoladi: tanlagan tilingiz va suratlarni qanday ko'rish qulayligi.",
        ],
      },
      {
        title: "Kirganingizda",
        body: [
          "Google'dan: ismingiz, email manzilingiz va profil suratingiz.",
          "Telegram'dan: ismingiz, username, suratingiz va Telegram ichidagi hisob raqamingiz. Xabarlarga ruxsat bersangiz, faqat buyurtmalaringiz haqida yozaman.",
          "Ismingiz izohlaringiz yonida ko'rinadi, uni o'zgartirishingiz mumkin. Boshqa mehmonlar hisobingizdan boshqa hech narsani ko'rmaydi.",
          "Hisobingizda saqlagan yopiq galereyalaringiz, buyurtmalaringiz va izohlaringiz ham turadi. Galereyani kim saqlagani va oxirgi marta qachon ochganini ko'raman.",
        ],
      },
      {
        title: "Suratga olishga yozilganingizda",
        body: [
          "Ismingiz, telefon yoki Telegram va suratga olish haqida aytganlaringiz. Bular kunni band qilish, siz bilan bog'lanish va suratga olish uchun kerak. Hisobsiz ham yozilish mumkin.",
        ],
      },
      {
        title: "Yozganingizda",
        body: [
          "Izoh yuborilishi bilan hammaga ko'rinadi. Sharh ham, agar uni oramizda qoldirishni tanlamasangiz. Ikkalasini ham o'zingiz o'chira olasiz.",
        ],
      },
      {
        title: "Sayt xavfsizligi uchun",
        body: [
          "Kimdir yozilganda yoki galereya kodini kiritganda, tarmoq manzili qayta o'qib bo'lmaydigan shaklda saqlanadi. Bu kodlarni taxmin qilish yoki yuzlab buyurtma yuborishning oldini oladi.",
        ],
      },
      {
        title: "Menga kim yordam beradi",
        body: [
          "Ma'lumotlar bazasi va kirish Supabase'da, sayt Vercel'da ishlaydi, suratlar Bunny'da saqlanadi, buyurtma, izoh va sharhlar haqidagi xabarlar menga Telegram orqali keladi. Bu xizmatlar O'zbekistondan tashqarida joylashgan va ma'lumotlarni faqat sayt ishlashi uchun saqlaydi.",
        ],
      },
      {
        title: "Cookie fayllari",
        body: [
          "Faqat sayt uchun zarurlari: hisobingizda qolishingiz, kod kiritilgandan keyin galereya 30 kun ochiq turishi, yangi buyurtma hisobingizga tushishi va tilingizni eslab qolish uchun.",
        ],
      },
      {
        title: "Hammasini o'chirish",
        body: [
          "Hisobingizni istalgan vaqtda hisob sahifasida o'chirishingiz mumkin. Kirish ma'lumotlari, saqlangan galereyalar va izohlar darhol o'chadi. Buyurtmalar ish tarixi sifatida menda qoladi, so'rasangiz ularni ham o'chiraman.",
        ],
      },
    ],
    contact: "Savolingiz bormi yoki siz haqingizdagi ma'lumotlar nusxasi kerakmi? Menga yozing:",
  },
};
