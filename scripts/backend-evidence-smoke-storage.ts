import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/backend/database.types.ts";
import { buildEvidenceObjectPath } from "../src/backend/evidence/index.ts";
import {
  createImageBytes,
  createOversizedBytes,
  createTextBytes,
  ensure,
} from "./backend-evidence-support.ts";

type EvidenceAdapter = ReturnType<
  typeof import("../src/backend/evidence/index.ts").createEvidenceAdapter
>;

export const runStorageSubmissionChecks = async (input: {
  readonly declarationId: string;
  readonly ownerClient: SupabaseClient<Database>;
  readonly ownerEvidence: EvidenceAdapter;
  readonly ownerId: string;
  readonly viewerClient: SupabaseClient<Database>;
  readonly viewerEvidence: EvidenceAdapter;
}) => {
  const invalidMimeUpload = await input.ownerClient.storage.from("evidence").upload(
    buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: "98000000-0000-0000-0000-000000000030",
    }),
    createTextBytes(),
    { contentType: "text/html", upsert: false },
  );
  const oversizedUpload = await input.ownerClient.storage.from("evidence").upload(
    buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: "98000000-0000-0000-0000-000000000031",
    }),
    createOversizedBytes(),
    { contentType: "image/jpeg", upsert: false },
  );
  const prefixUpload = await input.viewerClient.storage.from("evidence").upload(
    buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: "98000000-0000-0000-0000-000000000032",
    }),
    createImageBytes(),
    { contentType: "image/jpeg", upsert: false },
  );
  ensure(invalidMimeUpload.error !== null, "invalid MIME upload unexpectedly succeeded");
  ensure(oversizedUpload.error !== null, "oversized upload unexpectedly succeeded");
  ensure(prefixUpload.error !== null, "cross-owner prefix upload unexpectedly succeeded");

  const invalidPathSubmit = await input.ownerEvidence.submitEvidence({
    declarationId: input.declarationId,
    objectPath: `${input.ownerId}/wrong-prefix/98000000-0000-0000-0000-000000000040`,
    requestId: "98000000-0000-0000-0000-000000000041",
  });
  const missingObjectSubmit = await input.ownerEvidence.submitEvidence({
    declarationId: input.declarationId,
    objectPath: buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: "98000000-0000-0000-0000-000000000042",
    }),
    requestId: "98000000-0000-0000-0000-000000000043",
  });
  const otherOwnerSubmit = await input.viewerEvidence.submitEvidence({
    declarationId: input.declarationId,
    objectPath: buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: "98000000-0000-0000-0000-000000000044",
    }),
    requestId: "98000000-0000-0000-0000-000000000045",
  });
  ensure(
    !invalidPathSubmit.ok && invalidPathSubmit.error.kind === "stable_code",
    "invalid path submit did not yield a stable code",
  );
  ensure(
    !missingObjectSubmit.ok && missingObjectSubmit.error.kind === "stable_code",
    "missing object submit did not yield a stable code",
  );
  ensure(
    !otherOwnerSubmit.ok && otherOwnerSubmit.error.kind === "stable_code",
    "other owner submit did not yield a stable code",
  );

  const upload = await input.ownerEvidence.uploadEvidenceObject({
    body: createImageBytes(),
    contentType: "image/jpeg",
    declarationId: input.declarationId,
    ownerId: input.ownerId,
    requestId: "98000000-0000-0000-0000-000000000050",
  });
  if (!upload.ok) {
    throw new Error(JSON.stringify(upload.error));
  }

  const secondUpload = await input.ownerClient.storage.from("evidence").upload(
    buildEvidenceObjectPath({
      declarationId: input.declarationId,
      ownerId: input.ownerId,
      requestId: "98000000-0000-0000-0000-000000000051",
    }),
    createImageBytes(),
    { contentType: "image/jpeg", upsert: false },
  );
  const updateUpload = await input.ownerClient.storage
    .from("evidence")
    .update(upload.value.objectPath, createImageBytes(), {
      contentType: "image/jpeg",
      upsert: false,
    });
  const deleteUpload = await input.ownerClient.storage
    .from("evidence")
    .remove([upload.value.objectPath]);
  const listedObjects = await input.ownerClient.storage
    .from("evidence")
    .list(`${input.ownerId}/${input.declarationId}`);
  ensure(secondUpload.error !== null, "second upload unexpectedly succeeded");
  ensure(listedObjects.error === null, "evidence object listing unexpectedly failed");
  ensure((listedObjects.data?.length ?? 0) === 1, "expected exactly one stored evidence object");
  ensure(
    listedObjects.data?.[0]?.name === "98000000-0000-0000-0000-000000000050",
    "immutable evidence object was replaced or deleted",
  );

  const ownerSignedUrl = await input.ownerEvidence.createSignedEvidenceUrl({
    objectPath: upload.value.objectPath,
  });
  if (!ownerSignedUrl.ok) {
    throw new Error(JSON.stringify(ownerSignedUrl.error));
  }
  const viewerSignedUrl = await input.viewerEvidence.createSignedEvidenceUrl({
    objectPath: upload.value.objectPath,
  });
  ensure(!viewerSignedUrl.ok, "viewer signed URL unexpectedly succeeded before settlement");

  return {
    deleteUpload,
    invalidMimeUpload,
    invalidPathSubmit,
    missingObjectSubmit,
    otherOwnerSubmit,
    oversizedUpload,
    ownerSignedUrl: ownerSignedUrl.value,
    secondUpload,
    updateUpload,
    upload: upload.value,
  };
};
