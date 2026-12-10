/** AppMessageBar: an inline notice. The intent is always also stated in words by the title. */
import { MessageBar, MessageBarBody, MessageBarTitle, type MessageBarProps } from '@fluentui/react-components';
import type { ReactNode } from 'react';

export interface AppMessageBarProps extends Omit<MessageBarProps, 'children' | 'title'> {
  title: string;
  children?: ReactNode;
}

export function AppMessageBar({ title, children, ...rest }: AppMessageBarProps) {
  return (
    <MessageBar {...rest}>
      <MessageBarBody>
        <MessageBarTitle>{title}</MessageBarTitle>
        {children}
      </MessageBarBody>
    </MessageBar>
  );
}
