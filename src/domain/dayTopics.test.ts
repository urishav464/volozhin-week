import { describe, expect, it } from "vitest";
import { dayTopic } from "./dayTopics";

describe("dayTopic (v27)", () => {
  const settings = { day_topics: { "1": "תנ\"ך", "2": " ציונות ", "3": "גמרא", "4": "פילוסופיה" } };

  it("reads the day's topic, trimmed; Sunday has none", () => {
    expect(dayTopic(settings, 1)).toBe("תנ\"ך");
    expect(dayTopic(settings, 2)).toBe("ציונות");
    expect(dayTopic(settings, 4)).toBe("פילוסופיה");
    expect(dayTopic(settings, 0)).toBeNull();
  });

  it("no topics, an empty one or something that is not a line: none", () => {
    expect(dayTopic({}, 1)).toBeNull();
    expect(dayTopic(undefined, 1)).toBeNull();
    expect(dayTopic({ day_topics: { "1": "  " } }, 1)).toBeNull();
    expect(dayTopic({ day_topics: { "1": 5 as unknown as string } }, 1)).toBeNull();
    expect(dayTopic({ day_topics: { "1": "א".repeat(41) } }, 1)).toBeNull();
  });
});
