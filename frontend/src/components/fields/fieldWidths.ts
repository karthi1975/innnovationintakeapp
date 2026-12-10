/** Input widths follow the expected answer: words and names need the column, numbers and dates do not. */
import { makeStyles } from '@fluentui/react-components';

export const useFieldWidths = makeStyles({
  /** A title, a name or an email: most of the column (Fluent's default box is about 180px wide). */
  wide: { width: '100%', boxSizing: 'border-box' },
});
