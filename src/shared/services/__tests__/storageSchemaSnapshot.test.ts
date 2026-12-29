// 保存データの型を変えたら SCHEMA_VERSION を上げ、ensureMigratedUnlocked に移行を足してからスナップショットを更新する
// 項目間のルール（refine）はここに出ないため、古い版の保存データの見本は残したまま新しい版の見本を足す
import mockAsyncStorage from "@react-native-async-storage/async-storage/jest/async-storage-mock";
import { z } from "zod";
import { SCHEMA_VERSION } from "../storage";
import { practiceSessionSchema } from "@/shared/lib/schemas/practiceSession";
import { practicePhraseSchema } from "@/shared/lib/schemas/practicePhrase";
import { phraseAttemptSchema } from "@/shared/lib/schemas/phraseAttempt";
import { favoriteVideoSchema } from "@/shared/lib/schemas/favoriteVideo";
import { recentVideoSchema } from "@/shared/lib/schemas/recentVideo";
import { reminderSettingsSchema } from "@/shared/lib/schemas/reminderSettings";
import { tunerSettingsSchema } from "@/shared/lib/schemas/tunerSettings";
import { practiceSettingsSchema } from "@/shared/lib/schemas/practiceSettings";
import { PRACTICE_DRAFT_VERSION, practiceDraftSchema } from "@/shared/lib/schemas/practiceDraft";

jest.mock("@react-native-async-storage/async-storage", () => mockAsyncStorage);

describe("保存データの形式とスキーマバージョン", () => {
  it("形式を変えたときはスキーマバージョンも上がっている", () => {
    const schemas = {
      practiceSession: z.toJSONSchema(practiceSessionSchema),
      practicePhrase: z.toJSONSchema(practicePhraseSchema),
      phraseAttempt: z.toJSONSchema(phraseAttemptSchema),
      favoriteVideo: z.toJSONSchema(favoriteVideoSchema),
      recentVideo: z.toJSONSchema(recentVideoSchema),
      reminderSettings: z.toJSONSchema(reminderSettingsSchema),
      tunerSettings: z.toJSONSchema(tunerSettingsSchema),
      practiceSettings: z.toJSONSchema(practiceSettingsSchema),
    };

    expect({ SCHEMA_VERSION, schemas }).toMatchSnapshot(`schema v${SCHEMA_VERSION}`);
  });

  it("練習の続きの形式を変えたときは、専用の版も上がっている（移行せず、版が違う保存データは捨てる）", () => {
    expect(z.toJSONSchema(practiceDraftSchema)).toMatchSnapshot(`practice draft v${PRACTICE_DRAFT_VERSION}`);
  });
});
