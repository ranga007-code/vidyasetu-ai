import { describe, expect, it } from "vitest";
import {
  applyCaptionEvent,
  clearAllCaptions,
  clearCaptionChannel,
  createCaptionStore,
  getChannelEntries,
  getChannelText,
  splitCaptionSentences,
} from "../shared/captions.js";

describe("RC5.1 Shared Caption Reducer", () => {
  it("1. updates cumulative partial captions in-place even when source and target alternate", () => {
    let store = createCaptionStore();
    store = applyCaptionEvent(store, {
      source: "input",
      lang: "ta",
      text: "வணக்கம்",
      isFinal: false,
      seq: 1,
      mode: "cumulative",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "hi",
      text: "नमस्ते",
      isFinal: false,
      seq: 2,
      mode: "cumulative",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "input",
      lang: "ta",
      text: "வணக்கம் மாணவர்களே இன்று",
      isFinal: false,
      seq: 3,
      mode: "cumulative",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "hi",
      text: "नमस्ते छात्रों, आज हम",
      isFinal: false,
      seq: 4,
      mode: "cumulative",
      turnId: 1,
    });

    const ta = getChannelEntries(store, "input", "ta");
    const hi = getChannelEntries(store, "translated", "hi");
    expect(ta).toHaveLength(1);
    expect(hi).toHaveLength(1);
    expect(ta[0]?.text).toBe("வணக்கம் மாணவர்களே இன்று");
    expect(hi[0]?.text).toBe("नमस्ते छात्रों, आज हम");
  });

  it("2. handles incremental caption fragments cleanly", () => {
    let store = createCaptionStore();
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "en",
      text: "Hello ",
      isFinal: false,
      seq: 1,
      mode: "incremental",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "en",
      text: "students. ",
      isFinal: false,
      seq: 2,
      mode: "incremental",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "en",
      text: "Voltage is 3.5 volts.",
      isFinal: true,
      seq: 3,
      mode: "incremental",
      turnId: 1,
    });

    const en = getChannelEntries(store, "translated", "en");
    expect(en).toHaveLength(2);
    expect(en[0]).toMatchObject({ text: "Hello students.", isFinal: true });
    expect(en[1]).toMatchObject({ text: "Voltage is 3.5 volts.", isFinal: true });
  });

  it("3. preserves legitimate repetitions spoken by the teacher", () => {
    let store = createCaptionStore();
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "en",
      text: "Listen carefully. Listen carefully.",
      isFinal: true,
      seq: 1,
      mode: "cumulative",
      turnId: 1,
    });
    // Repeat again in turn 2
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "en",
      text: "Listen carefully.",
      isFinal: true,
      seq: 2,
      mode: "cumulative",
      turnId: 2,
    });

    const en = getChannelEntries(store, "translated", "en");
    expect(en).toHaveLength(3);
    expect(en.map((e) => e.text)).toEqual([
      "Listen carefully.",
      "Listen carefully.",
      "Listen carefully.",
    ]);
  });

  it("4. handles Tamil, Hindi (danda), and English Unicode sentence splitting cleanly", () => {
    expect(
      splitCaptionSentences(
        "வணக்கம் மாணவர்களே. ஓம் விதி V = I × R ஆகும். மின்னோட்டம் 3 ஆம்பியர் ஆகும்."
      )
    ).toEqual([
      "வணக்கம் மாணவர்களே.",
      "ஓம் விதி V = I × R ஆகும்.",
      "மின்னோட்டம் 3 ஆம்பியர் ஆகும்.",
    ]);

    expect(
      splitCaptionSentences(
        "नमस्ते छात्रों। वोल्टेज 12 वोल्ट और प्रतिरोध 4 ओम है, तो करंट 3 एम्पीयर होगा।"
      )
    ).toEqual([
      "नमस्ते छात्रों।",
      "वोल्टेज 12 वोल्ट और प्रतिरोध 4 ओम है, तो करंट 3 एम्पीयर होगा।",
    ]);

    expect(splitCaptionSentences("Voltage is 12.5 V. Current is 3 A.")).toEqual([
      "Voltage is 12.5 V.",
      "Current is 3 A.",
    ]);
  });

  it("5. preserves completed sentences chronologically across multiple turns and ignores stale seq", () => {
    let store = createCaptionStore();
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "hi",
      text: "नमस्ते छात्रों। आज हम ओम के नियम के बारे में सीखेंगे। वोल्टेज बराबर",
      isFinal: false,
      seq: 5,
      mode: "cumulative",
      turnId: 1,
    });
    // Out-of-order stale event (seq 4 < 5) must be ignored
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "hi",
      text: "नमस्ते",
      isFinal: false,
      seq: 4,
      mode: "cumulative",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "hi",
      text: "नमस्ते छात्रों। आज हम ओम के नियम के बारे में सीखेंगे। वोल्टेज बराबर करंट गुणा प्रतिरोध।",
      isFinal: true,
      seq: 6,
      mode: "cumulative",
      turnId: 1,
    });

    const hi = getChannelEntries(store, "translated", "hi");
    expect(hi.map((e) => e.text)).toEqual([
      "नमस्ते छात्रों।",
      "आज हम ओम के नियम के बारे में सीखेंगे।",
      "वोल्टेज बराबर करंट गुणा प्रतिरोध।",
    ]);
    expect(hi.every((e) => e.isFinal)).toBe(true);
  });

  it("6. clears stale captions cleanly on language switch, stop, reconnect, and reset", () => {
    let store = createCaptionStore();
    store = applyCaptionEvent(store, {
      source: "input",
      lang: "ta",
      text: "வணக்கம்.",
      isFinal: true,
      seq: 1,
      mode: "cumulative",
      turnId: 1,
    });
    store = applyCaptionEvent(store, {
      source: "translated",
      lang: "hi",
      text: "नमस्ते।",
      isFinal: true,
      seq: 2,
      mode: "cumulative",
      turnId: 1,
    });

    const switched = clearCaptionChannel(store, "translated");
    expect(getChannelEntries(switched, "translated", "hi")).toHaveLength(0);
    expect(getChannelText(switched, "input", "ta")).toBe("வணக்கம்.");

    const reset = clearAllCaptions(switched);
    expect(getChannelEntries(reset, "input", "ta")).toHaveLength(0);
    expect(getChannelEntries(reset, "translated", "en")).toHaveLength(0);
  });
});
