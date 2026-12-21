import { LinkIcon } from "@sanity/icons/Link";
import { UnlinkIcon } from "@sanity/icons/Unlink";
import { Button, Card, Flex, Stack, Text } from "@sanity/ui";
import { useEffect, useState } from "react";
import {
  type StringInputProps,
  set,
  unset,
  useClient,
  useCurrentUser,
} from "sanity";

import { API_VERSION } from "@/utils/constant";
import { isAdministrator } from "@/utils/current-user";

/** The linked account's name, or undefined while loading and if unreadable. */
function useAccountName(userId: string | undefined) {
  const client = useClient({ apiVersion: API_VERSION });
  const [account, setAccount] = useState<{ id: string; name: string }>();

  useEffect(() => {
    if (!userId) return;
    const subscription = client.observable.users.getById(userId).subscribe({
      next: (user) => setAccount({ id: userId, name: user.displayName }),
      // A removed account can't be read; the generic label covers it.
      error: () => setAccount(undefined),
    });
    return () => subscription.unsubscribe();
  }, [client, userId]);

  return account && account.id === userId ? account.name : undefined;
}

/**
 * Links an author to the Studio account of the person who writes as them,
 * so new articles start with them in the byline. Stores only the Sanity
 * user id: the dataset is public, so no email.
 */
export function StudioAccountInput(props: StringInputProps) {
  const { value, onChange, readOnly } = props;
  const currentUser = useCurrentUser();
  const linkedName = useAccountName(value);
  const isMe = Boolean(value && value === currentUser?.id);
  const canUnlink = isMe || isAdministrator(currentUser);

  if (!value) {
    return (
      <Card padding={3} radius={2} border>
        <Flex align="center" justify="space-between" gap={3}>
          <Text size={1} muted>
            Not linked. Link it so new articles start with this author in the
            byline.
          </Text>
          <Button
            icon={LinkIcon}
            text="This is me"
            mode="ghost"
            disabled={readOnly || !currentUser}
            onClick={() => currentUser && onChange(set(currentUser.id))}
          />
        </Flex>
      </Card>
    );
  }

  return (
    <Card padding={3} radius={2} border tone={isMe ? "positive" : "default"}>
      <Flex align="center" justify="space-between" gap={3}>
        <Stack gap={2}>
          <Text size={1} weight="medium">
            {isMe
              ? "Linked to you"
              : `Linked to ${linkedName ?? "a Studio account"}`}
          </Text>
          <Text size={0} muted>
            {value}
          </Text>
        </Stack>
        {canUnlink && (
          <Button
            icon={UnlinkIcon}
            text="Unlink"
            mode="ghost"
            tone="critical"
            disabled={readOnly}
            onClick={() => onChange(unset())}
          />
        )}
      </Flex>
    </Card>
  );
}
