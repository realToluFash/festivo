import type { Pair } from './GuestAnswersModel';

export const FULL_PAIRS: readonly Pair[] = [
  {
    id: 'qa-full-1',
    question:
      'When does the shuttle leave the hotel on Thursday, where do we wait for it, and can we still catch it if we arrive late?',
    answer:
      'The shuttle leaves the front of the hotel at six, and again at half past six for anybody who misses it. Wait by the main doors, where someone with a list will be standing from a quarter to. You do not need a ticket and nothing has to be paid. If you are late, tell the front desk and they will call the driver, who can come back once more before the ceremony starts. After the party the first shuttle back is at midnight, and the last one leaves at a quarter past one. It will stop only at the hotel.',
  },
  {
    id: 'qa-full-2',
    question:
      'What should we wear to the ceremony and the dinner, and do we need to bring more shoes for the dancing later that night?',
    answer:
      'Formal dress, or traditional dress if you prefer. Colour is very welcome, and there is nothing you should avoid. The ceremony is indoors and the hall is cool in the evening, so bring a jacket or a shawl. Part of the drinks is outside on grass, where thin heels sink, and the dancing goes on until one in the morning, so a second pair of shoes is a good idea. The cloakroom by the main doors is staffed all night and will keep your shoes and coats for you. There is nothing to pay for it there. Enjoy!',
  },
  {
    id: 'qa-full-3',
    question:
      'Can our children come to the whole night, and is there somewhere quiet they can rest when the music starts after dinner?',
    answer:
      'Children named on your invitation are welcome all evening. They have their own dinner at seven, and the kitchen knows about the needs you told us. From eight there is a quiet room next to the hall, with books, blankets and a sofa, and two people stay there until we close. Please walk your children there yourselves and tell them your table number, so that they can find you. The music is loud close to the stage, so we have put families at the tables near the doors. Prams can stay by the cloakroom.',
  },
  {
    id: 'qa-full-4',
    question:
      'Is there a gift list, and if we would like to bring something with us that day, who should we give it to when we arrive?',
    answer:
      'No, there is no gift list. Having you with us is what we want, and many of you are travelling a long way to be there. If you would still like to bring something, a card is perfect, and there is a box for cards on the table by the main doors from five in the afternoon. Please do not bring anything bigger, because we fly two days later and cannot take it with us. If something has to be sent, write to us here first and we will tell you where it can go. Thank you very much for thinking of it at all.',
  },
  {
    id: 'qa-full-5',
    question:
      'Where can we leave our cases on Friday morning if our flight is in the evening, and until what time can we collect them?',
    answer:
      'Leave your bags at the front desk from eight on Friday and collect them any time before six. Put your name and room number on each bag. The desk has labels if you need them. Keep passports, medicine and anything valuable with you, because other guests use the same store room. If your flight leaves later than that, tell the desk when you drop the bags off and they will move them to the night office, where someone is always on duty. Its bell is behind the lifts on the ground floor. It is all free.',
  },
];

/** 500 characters with no space or mark to wrap at. */
export const UNBROKEN: Pair = {
  id: 'qa-unbroken',
  question: 'Where is the map?',
  answer: 'wwwtheLandmarkMarylebone2026mapOfTheWayFromTheHotelToTheDoor'.repeat(9).slice(0, 500),
};
