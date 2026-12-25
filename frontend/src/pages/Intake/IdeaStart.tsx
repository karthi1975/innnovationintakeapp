/**
 * IdeaStart (`/new/:typeId`): the one choice before the first question (D-51). Two ways in, both named in
 * plain words, switchable later without losing answers. Choosing one creates the draft and opens it.
 * HCI: Gulf of execution (one front door), Constraints (a type that cannot start says why), Tolerance
 * (nothing is sent; a draft is saved), Learned helplessness (a failed create says so and offers Try again).
 */
import { Text, makeStyles, tokens } from "@fluentui/react-components";
import { density, textStyle } from "../../theme/density.ts";
import { DocumentEdit20Regular, Sparkle20Regular } from "@fluentui/react-icons";
import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import {
  AppButton,
  AppLink,
  AppMessageBar,
} from "../../components/common/index.ts";
import { usePageTitle } from "../../components/layout/usePageTitle.ts";
import { AppModeOption } from "../../components/submission/index.ts";
import { useCreateSubmission } from "../../hooks/queries/useSubmissions.ts";
import { useDefinition, useTypes } from "../../hooks/queries/useTypes.ts";
import { reviewQuestionIds } from "../../components/routing/index.ts";
import { toApiFailure } from "../../services/submissionService.ts";
import { withArticle } from "../../components/layout/article.ts";
import { Loading, LoadFailed } from "./pageState.tsx";

const useStyles = makeStyles({
  page: {
    display: "flex",
    flexDirection: "column",
    rowGap: density.gap.section,
    maxWidth: density.width.read,
  },
  title: { ...textStyle.pageTitle },
  head: { display: "flex", flexDirection: "column", rowGap: density.gap.tight },
  cards: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fit, minmax(${density.width.measure}, 1fr))`,
    gap: density.gap.section,
  },
  muted: {
    ...textStyle.body,
    color: tokens.colorNeutralForeground2,
    margin: 0,
  },
});

export function IdeaStart() {
  const styles = useStyles();
  const navigate = useNavigate();
  const { typeId = "" } = useParams();
  const types = useTypes();
  const create = useCreateSubmission();
  const type = types.data?.find((t) => t.id === typeId);
  // A type whose questions carry routing suggestions (`ai.whenNotStated`) takes them one at a time inside the questions, so the
  // one-screen "describe it" way in is not offered. The definition is read only for a type that offers AI drafting.
  const definition = useDefinition(type?.aiDraft ? typeId : undefined, type?.publishedVersion ?? undefined);
  const describeOffered = type?.aiDraft === true && !(definition.data && reviewQuestionIds(definition.data).size > 0);
  const waitingForDefinition = type?.aiDraft === true && definition.isLoading;
  usePageTitle(type ? `Start ${withArticle(type.label)} request` : "Start a request");

  const begin = (mode: "describe" | "edit"): void => {
    create.mutate(
      { typeId },
      {
        onSuccess: (res) => {
          const id =
            res.audience === "submitter" ? res.view.id : res.submission.id;
          // Replace, not push: Back from the questions must not return to this page, which would start a second draft.
          void navigate(`/submissions/${id}/${mode}`, { replace: true });
        },
      },
    );
  };

  // One front door: when the catalog lists a single type and it has only the one way in (no AI drafting), there is
  // nothing to choose, so the draft is created and the questions open at once. Several types: the page shows as before.
  const soleType = types.data?.length === 1 && type?.startable === true && !waitingForDefinition && !describeOffered;
  const opened = useRef(false);
  useEffect(() => {
    if (!soleType || opened.current) return;
    opened.current = true;
    begin("edit");
    // Runs once, when the catalog has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soleType]);

  if (types.isPending || waitingForDefinition) return <Loading what="the request types" />;
  if (types.isError && types.data === undefined)
    return (
      <LoadFailed
        what="the request types"
        error={types.error}
        onRetry={() => void types.refetch()}
      />
    );
  if (!type || !type.startable) {
    return (
      <AppMessageBar
        intent="info"
        title="This request type cannot be started yet."
      >
        Its questions have not been added.{" "}
        <AppLink to="/">Back to the start page</AppLink>
      </AppMessageBar>
    );
  }

  const failure = create.isError ? toApiFailure(create.error) : null;
  const busy = create.isPending;
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <Text as="h1" className={styles.title}>
          {`Start ${withArticle(type.label)} request`}
        </Text>
        <p className={styles.muted}>
          {describeOffered
            ? "Choose how to begin. You can switch at any time, and your answers stay."
            : "You will answer the questions one at a time."}
        </p>
      </div>
      {failure ? (
        <div role="alert">
          <AppMessageBar
            intent="error"
            title="We could not start your request."
          >
            {failure.network
              ? "We could not reach the server. Check your connection, then choose again."
              : failure.message}
          </AppMessageBar>
        </div>
      ) : null}
      {/* A choice between two ways in, so neither is the page's one primary action. A type without AI drafting offers only the form. */}
      <div className={styles.cards}>
        {describeOffered ? (
          <AppModeOption title="Describe it and let AI draft the answers">
            <Text>
              Write about your idea in your own words. AI suggests answers, and
              nothing is filled in until you accept it.
            </Text>
            <div>
              <AppButton
                variant="secondary"
                icon={<Sparkle20Regular />}
                disabledFocusable={busy}
                onClick={() => begin("describe")}
              >
                Describe my idea
              </AppButton>
            </div>
          </AppModeOption>
        ) : null}
        <AppModeOption title="Answer the questions myself">
          <Text>
            One question at a time, with help for each. You check everything
            before it is sent.
          </Text>
          <div>
            <AppButton
              variant="secondary"
              icon={<DocumentEdit20Regular />}
              disabledFocusable={busy}
              onClick={() => begin("edit")}
            >
              Start the questions
            </AppButton>
          </div>
        </AppModeOption>
      </div>
      {busy ? (
        <div role="status">
          <Text>Setting up your draft…</Text>
        </div>
      ) : null}
      <div>
        <AppLink to="/">Back to the start page</AppLink>
      </div>
    </div>
  );
}
