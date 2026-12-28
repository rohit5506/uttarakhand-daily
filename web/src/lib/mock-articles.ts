import type { Article } from "./types";

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export const MOCK_ARTICLES: Article[] = [
  {
    id: "mock-001",
    headline:
      "Uttarakhand Cabinet Approves Single-Window Portal for Hill-District Homestay Registrations",
    summary:
      "The state cabinet in Dehradun cleared a unified digital approval system aimed at cutting registration wait times from 45 days to 7 for rural homestay operators across Kumaon and Garhwal.",
    category: "Government",
    district: "Dehradun",
    source_name: "Garhwal Post",
    original_url: "https://garhwalpost.in/",
    image_url: null,
    original_language: "en",
    published_at: hoursAgo(1),
    created_at: hoursAgo(1),
  },
  {
    id: "mock-002",
    headline:
      "IMD Issues Yellow Alert for Heavy Rain and Fog Across Chamoli and Upper Garhwal Valleys",
    summary:
      "Meteorological officials have advised Char Dham commuters and local residents near Joshimath and Karnaprayag to plan travel carefully over the next 36 hours due to reduced visibility and possible landslides.",
    category: "Alerts",
    district: "Chamoli",
    source_name: "Amar Ujala",
    original_url: "https://www.amarujala.com/uttarakhand",
    image_url: null,
    original_language: "hi",
    published_at: hoursAgo(2),
    created_at: hoursAgo(2),
  },
  {
    id: "mock-003",
    headline:
      "Haldwani Ring Road and Elevated Corridor Survey Enters Final Phase",
    summary:
      "Engineers have completed geotechnical testing along the key bypass stretch designed to ease seasonal tourist congestion moving between the plains and Nainital, Bhimtal, and Mukteshwar.",
    category: "Development",
    district: "Haldwani",
    source_name: "Dainik Jagran",
    original_url: "https://www.jagran.com/uttarakhand",
    image_url: null,
    original_language: "hi",
    published_at: hoursAgo(4),
    created_at: hoursAgo(4),
  },
  {
    id: "mock-004",
    headline:
      "Almora Women's Cooperative Turns Traditional Aipan Art into a Thriving Export Brand",
    summary:
      "More than 120 artisans from villages surrounding Almora have doubled their annual household income after partnering with design mentors to ship hand-painted homeware to buyers across India and Europe.",
    category: "Good News",
    district: "Almora",
    source_name: "The Tribune",
    original_url: "https://www.tribuneindia.com/",
    image_url: null,
    original_language: "en",
    published_at: hoursAgo(6),
    created_at: hoursAgo(6),
  },
  {
    id: "mock-005",
    headline:
      "Nainital Lake Conservation Drive Removes Six Tonnes of Silt and Plastic Before Peak Season",
    summary:
      "Civic volunteers, boatmen unions, and district officials wrapped up a week-long shoreline cleanup across Mallital and Tallital, restoring drainage inlets ahead of the upcoming holiday rush.",
    category: "Good News",
    district: "Nainital",
    source_name: "The Times of India",
    original_url: "https://timesofindia.indiatimes.com/city/dehradun",
    image_url: null,
    original_language: "en",
    published_at: hoursAgo(9),
    created_at: hoursAgo(9),
  },
  {
    id: "mock-006",
    headline:
      "Rishikesh–Karnaprayag Rail Link Completes Crucial Tunnel Breakthrough Near Devprayag",
    summary:
      "Railway officials confirmed that construction teams broke through a major mountain tunnel section ahead of schedule, marking another milestone for all-weather rail connectivity in the Himalayan foothills.",
    category: "Development",
    district: "Rishikesh",
    source_name: "Hindustan",
    original_url: "https://www.livehindustan.com/uttarakhand",
    image_url: null,
    original_language: "hi",
    published_at: hoursAgo(13),
    created_at: hoursAgo(13),
  },
  {
    id: "mock-007",
    headline:
      "Haridwar Administration Launches Dedicated Electric Shuttle Loop for Har Ki Pauri",
    summary:
      "Twenty low-floor electric buses now connect the railway station, Chandi Ghat, and Har Ki Pauri every ten minutes in an effort to curb tailpipe emissions and manage evening Ganga Aarti crowds.",
    category: "Local",
    district: "Haridwar",
    source_name: "The Times of India",
    original_url: "https://timesofindia.indiatimes.com/city/dehradun",
    image_url: null,
    original_language: "en",
    published_at: hoursAgo(18),
    created_at: hoursAgo(18),
  },
  {
    id: "mock-008",
    headline:
      "Pithoragarh District Rolls Out Mobile Health Vans for Remote Border Gram Panchayats",
    summary:
      "State health department teams equipped with telemedicine links and basic diagnostics have begun weekly rotations to high-altitude villages across Dharchula and Munsiyari blocks.",
    category: "Government",
    district: "Pithoragarh",
    source_name: "Dainik Jagran",
    original_url: "https://www.jagran.com/uttarakhand",
    image_url: null,
    original_language: "hi",
    published_at: hoursAgo(26),
    created_at: hoursAgo(26),
  },
];
