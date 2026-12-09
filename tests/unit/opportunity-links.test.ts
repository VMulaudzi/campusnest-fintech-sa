import { describe, expect, it } from "vitest";
import { extractLinks, isSpecificListingUrl, pickListingLink } from "@/lib/opportunity-links";

const HOME = "https://www.zabursaries.co.za/";

describe("precise Apply links", () => {
  it("treats a directory home page or search page as not precise", () => {
    expect(isSpecificListingUrl(HOME)).toBe(false);
    expect(isSpecificListingUrl("https://www.careers24.com/jobs/kw-graduate/")).toBe(false);
    expect(isSpecificListingUrl("https://www.zabursaries.co.za/?s=takealot")).toBe(false);
    expect(
      isSpecificListingUrl("https://www.zabursaries.co.za/learnerships/takealot-learnerships/"),
    ).toBe(true);
  });

  it("finds the Takealot learnership page, not the list of all bursaries", () => {
    const html = `
      <a href="/">Home</a>
      <a href="/bursaries/">All bursaries</a>
      <a href="https://www.zabursaries.co.za/learnerships/shoprite-learnerships/">Shoprite Learnerships</a>
      <a href="https://www.zabursaries.co.za/learnerships/takealot-learnerships/">Takealot Learnerships</a>`;
    const links = extractLinks(html, HOME);
    expect(pickListingLink("Takealot Learnership Programme", "Takealot", links, HOME)).toBe(
      "https://www.zabursaries.co.za/learnerships/takealot-learnerships/",
    );
  });

  it("never sends a student to another company's page", () => {
    const links = [
      {
        url: "https://www.zabursaries.co.za/learnerships/shoprite-learnerships/",
        text: "Shoprite Learnerships",
      },
    ];
    expect(pickListingLink("Takealot Learnership", "Takealot", links, HOME)).toBeNull();
  });

  it("ignores tracking numbers on job advert links", () => {
    const links = extractLinks(
      `<a href="/jobs/adverts/2394229-engineering-graduate-johannesburg-cbd/?jobindex=5">Engineering Graduate</a>`,
      "https://www.careers24.com/jobs/kw-graduate/",
    );
    expect(links[0]!.url).toBe(
      "https://www.careers24.com/jobs/adverts/2394229-engineering-graduate-johannesburg-cbd/",
    );
  });
});

describe("vague job titles", () => {
  const links = [
    {
      url: "https://www.careers24.com/jobs/adverts/2394167-junior-design-engineer-graduate-east-rand/",
      text: "",
    },
    {
      url: "https://www.careers24.com/jobs/adverts/2353395-senior-trade-admin-assistant-somerset-west/",
      text: "",
    },
    {
      url: "https://www.careers24.com/jobs/adverts/2347407-electrical-graduate-project-engineer-solar-centurion/",
      text: "",
    },
  ];
  it("does not guess a different job", () => {
    expect(pickListingLink("Graduate Engineer", null, links)).toBeNull();
    expect(pickListingLink("Financial Assistant Somerset West", null, links)).toBeNull();
    expect(pickListingLink("Graduate", null, links)).toBeNull();
  });
  it("still finds the exact advert", () => {
    expect(pickListingLink("Electrical Graduate Project Engineer (solar)", null, links)).toBe(
      links[2]!.url,
    );
  });
});
