import beyondVideo from "@/assets/video-demo.mp4.asset.json";
import combinedVideo from "@/assets/video-combined-fictitious-names.mp4.asset.json";
import originalVideo from "@/assets/video-original.mp4.asset.json";
import posterBeyond from "@/assets/poster-beyond.jpg.asset.json";
import posterCombined from "@/assets/poster-combined.jpg.asset.json";
import universitiesVideo from "@/assets/video-universities-film-v5.mp4.asset.json";
import posterUniversities from "@/assets/poster-universities.jpg.asset.json";
import transparencyVideo from "@/assets/video-transparency-film-v3.mp4.asset.json";
import posterTransparency from "@/assets/poster-transparency.jpg.asset.json";
import posterOriginal from "@/assets/poster-original.jpg.asset.json";

export type DemoVideo = {
  id: string;
  title: string;
  desc: string;
  src: string;
  poster: string;
  /** Separate English subtitle file, shown over the picture. */
  captions?: string;
  /**
   * The film already has its spoken words printed into the picture, so an
   * extra subtitle file would sit on top of them and show the text twice.
   */
  captionsBuiltIn?: boolean;
};

/**
 * Every demo film, shown on /demo and in the home page showcase. All of them
 * stay in the app — the newer films lead, the older ones sit below. Each entry
 * points at the real uploaded file — the "original" tour is its own video, not
 * a copy of the combined one.
 */
export const DEMO_VIDEOS: DemoVideo[] = [
  {
    id: "transparency",
    title: "Better housing, together",
    desc: "Students report issues, providers fix them, universities monitor and enforce — with a narrator's voice over every scene.",
    src: transparencyVideo.url,
    poster: posterTransparency.url,
    captions: "/captions/grow-link-transparency.en.vtt",
  },
  {
    id: "universities",
    title: "Grow-Link for universities",
    desc: "Accreditation results, NSFAS ratios, Wi-Fi tests, stamped photos and funding — in 80 seconds.",
    src: universitiesVideo.url,
    poster: posterUniversities.url,
    captionsBuiltIn: true,
  },
  {
    id: "combined",
    title: "Grow-Link: the full story",
    desc: "The complete tour — and how we go beyond with Nexus and Thrive.",
    src: combinedVideo.url,
    poster: posterCombined.url,
    captions: "/captions/grow-link-combined.en.vtt",
  },
  {
    id: "original",
    title: "How Grow-Link works",
    desc: "The original short tour of the ecosystem.",
    src: originalVideo.url,
    poster: posterOriginal.url,
    captions: "/captions/grow-link-original.en.vtt",
  },
  {
    id: "beyond",
    title: "We go beyond: Nexus & Thrive",
    desc: "Careers, mentors, and student wellbeing support.",
    src: beyondVideo.url,
    poster: posterBeyond.url,
    captions: "/captions/grow-link-beyond.en.vtt",
  },
];
