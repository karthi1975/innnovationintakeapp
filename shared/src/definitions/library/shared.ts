import { addQuestion, addSection, doorQuestion, type LibraryItem } from './common.ts';

/** Two questions that more than one instrument needs (EDW and the Lean Business Case ask the scope; the IRQ panel shows the users). Asked once. */
export const DOOR_SHARED_SECTION_ID = 'doorShared';

export const DOOR_SHARED: LibraryItem = {
  id: 'door-shared',
  label: 'Shared IT domain questions',
  description: 'The scope and the number of users. The EDW intake, the Lean Business Case and the IRQ copy panel all use them, so they are asked once.',
  requires: [],
  edits: [
    addSection({ id: DOOR_SHARED_SECTION_ID, title: 'Scope and users' }),
    addQuestion(doorQuestion({ id: 'door.inScope', sectionId: DOOR_SHARED_SECTION_ID, label: 'What is the scope of the project?', type: 'longText', source: 'EDW Intake.pdf; Lean Business Case, In Scope' })),
    addQuestion(
      doorQuestion({
        id: 'door.usersSupported',
        sectionId: DOOR_SHARED_SECTION_ID,
        label: 'How many users, departments, or business areas will this solution support?',
        type: 'longText',
        source: 'EDW Intake.pdf',
      }),
    ),
  ],
};
