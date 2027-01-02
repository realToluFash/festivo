export interface ChangeNoteMarksBoard {
  title: string;
  what: string;
  href: string;
}

/** sc-189078's states: a sent change note in a guest's conversation, each delivery mark beside the first line of its own result. */
export const CHANGE_NOTE_MARKS_BOARDS: readonly ChangeNoteMarksBoard[] = [
  {
    title: 'iPhone SE · French · email wraps',
    what: 'E-mail · Non envoyé · Aucune adresse e-mail on two lines, the red mark beside the first, then Pas encore vu',
    href: '/demo/change-note-marks?width=se&lang=fr',
  },
  {
    title: 'Android 360dp · French · email wraps',
    what: 'QA2’s phone: the mark beside the first line, the rest under the words',
    href: '/demo/change-note-marks?width=android&lang=fr',
  },
  {
    title: 'iPhone SE · English',
    what: 'Email · Not sent · No email address; the mark beside the first line, whether it fits or wraps',
    href: '/demo/change-note-marks?width=se&lang=en',
  },
  {
    title: 'Wider · French · fits on one line',
    what: 'The mark, the status and the reason share one line',
    href: '/demo/change-note-marks?width=wide&lang=fr',
  },
  {
    title: 'Wider · English · fits on one line',
    what: 'The mark, the status and the reason share one line',
    href: '/demo/change-note-marks?width=wide&lang=en',
  },
  {
    title: 'iPhone SE · French · email and SMS',
    what: 'The email result wraps beside its red mark; SMS · Remis beside its own mark',
    href: '/demo/change-note-marks?width=se&lang=fr&channels=both',
  },
  {
    title: 'iPhone SE · French · their page opened',
    what: 'Regression: both results, then Vu à 19:02 below them, in the event’s time',
    href: '/demo/change-note-marks?width=se&lang=fr&channels=both&seen=yes',
  },
  {
    title: 'This phone · French',
    what: 'The note at this phone’s width and text size',
    href: '/demo/change-note-marks?width=phone&lang=fr&channels=both',
  },
];
