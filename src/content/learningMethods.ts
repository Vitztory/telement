/**
 * Ways to learn and explore, grouped into five calm categories. These are not
 * experiments with steps and check-ins: they are the "how" behind any small
 * experiment (shadowing, a coffee chat, a workshop...). The Experiments page
 * shows them as optional inspiration, and the Element Advisor may use them to
 * adapt the experiment it proposes. Text lives in messages/<locale>/learningMethods.json.
 */
export interface LearningMethodCategory {
  id: string;
  methodIds: string[];
}

export const LEARNING_METHOD_CATEGORIES: LearningMethodCategory[] = [
  {
    id: "people",
    methodIds: [
      "coffeeChat", "friendTalk", "mentoring", "personalGuide", "counseling", "supervision",
      "professionalInquiry", "interviews", "jobShadowing", "dialogue", "discussions",
      "learningCommunity", "studyGroup", "peerReview", "feedback360",
    ],
  },
  {
    id: "doing",
    methodIds: [
      "experiential", "taskTrial", "onTheJob", "roleSwap", "projects", "internship",
      "teachTopic", "committees", "teamDevelopment", "learningLab", "workshops", "volunteering",
    ],
  },
  {
    id: "exposure",
    methodIds: ["trips", "visits", "exhibitions", "conferences", "seminars", "lectures", "observation", "sabbatical"],
  },
  {
    id: "reflection",
    methodIds: ["reading", "journaling", "developmentPlan", "writing", "research", "inquiry", "lessonsLearned", "meetings"],
  },
  {
    id: "digital",
    methodIds: [
      "onlineLearning", "computerTraining", "trainingCourses", "certification", "briefings",
      "businessGames", "caseStudies", "benchmarking", "videoFeedback", "managerReview", "assessmentCenters",
    ],
  },
];

export const LEARNING_METHOD_IDS = LEARNING_METHOD_CATEGORIES.flatMap((c) => c.methodIds);
