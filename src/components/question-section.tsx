import { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { TooltipButton } from "./tooltip-button";
import { Volume2, VolumeX, CheckCircle2 } from "lucide-react";
import { RecordAnswer } from "./record-answer";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@clerk/clerk-react";
import { useParams } from "react-router-dom";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/config/firebase.config";

interface QuestionSectionProps {
  questions: { question: string; answer: string }[];
}

export const QuestionSection = ({ questions }: QuestionSectionProps) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isWebCam, setIsWebCam] = useState(false);
  const [activeTab, setActiveTab] = useState(questions[0]?.question || "");
  const [answeredQuestions, setAnsweredQuestions] = useState<Set<string>>(new Set());
  const { userId } = useAuth();
  const { interviewId } = useParams();

  const [currentSpeech, setCurrentSpeech] =
    useState<SpeechSynthesisUtterance | null>(null);

  // Load already answered questions on mount
  useEffect(() => {
    const loadAnsweredQuestions = async () => {
      if (!userId || !interviewId) return;

      try {
        const userAnswerQuery = query(
          collection(db, "userAnswers"),
          where("userId", "==", userId),
          where("mockIdRef", "==", interviewId)
        );

        const querySnap = await getDocs(userAnswerQuery);
        const answered = new Set<string>();
        
        querySnap.forEach((doc) => {
          const data = doc.data();
          if (data.question) {
            answered.add(data.question);
          }
        });

        setAnsweredQuestions(answered);

        // Find first unanswered question and set it as active
        const firstUnanswered = questions.find((q) => !answered.has(q.question));
        if (firstUnanswered) {
          setActiveTab(firstUnanswered.question);
        }
      } catch (error) {
        console.error("Error loading answered questions:", error);
      }
    };

    loadAnsweredQuestions();
  }, [userId, interviewId, questions]);

  const handlePlayQuestion = (qst: string) => {
    if (isPlaying && currentSpeech) {
      // stop the speech if already playing
      window.speechSynthesis.cancel();
      setIsPlaying(false);
      setCurrentSpeech(null);
    } else {
      if ("speechSynthesis" in window) {
        const speech = new SpeechSynthesisUtterance(qst);
        window.speechSynthesis.speak(speech);
        setIsPlaying(true);
        setCurrentSpeech(speech);

        // handle the speech end
        speech.onend = () => {
          setIsPlaying(false);
          setCurrentSpeech(null);
        };
      }
    }
  };

  const handleQuestionAnswered = (questionText: string) => {
    // Mark question as answered
    setAnsweredQuestions((prev) => new Set([...prev, questionText]));
    
    // Find current question index
    const currentIndex = questions.findIndex((q) => q.question === activeTab);
    
    // Move to next question if not the last one
    if (currentIndex < questions.length - 1) {
      const nextQuestion = questions[currentIndex + 1];
      setActiveTab(nextQuestion.question);
    }
  };

  const handleSkipQuestion = () => {
    const currentIndex = questions.findIndex((q) => q.question === activeTab);
    
    // Move to next question if not the last one
    if (currentIndex < questions.length - 1) {
      const nextQuestion = questions[currentIndex + 1];
      setActiveTab(nextQuestion.question);
    }
  };

  const remainingQuestions = questions.length - answeredQuestions.size;

  return (
    <div className="w-full min-h-96 border rounded-md p-4">
      {/* Progress indicator */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-sm">
            {remainingQuestions} {remainingQuestions === 1 ? 'question' : 'questions'} remaining
          </Badge>
          <Badge variant="outline" className="text-sm">
            {answeredQuestions.size} of {questions.length} answered
          </Badge>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="w-full space-y-12"
        orientation="vertical"
      >
        <TabsList className="bg-transparent w-full flex flex-wrap items-center justify-start gap-4">
          {questions?.map((tab, i) => {
            const isAnswered = answeredQuestions.has(tab.question);
            return (
              <TabsTrigger
                className={cn(
                  "data-[state=active]:bg-emerald-200 data-[state=active]:shadow-md text-xs px-2",
                  isAnswered && "bg-green-100 border border-green-300"
                )}
                key={tab.question}
                value={tab.question}
              >
                <span className="flex items-center gap-1">
                  {isAnswered && <CheckCircle2 className="min-w-3 min-h-3 text-green-600" />}
                  {`Question #${i + 1}`}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {questions?.map((tab, i) => (
          <TabsContent key={i} value={tab.question}>
            <p className="text-base text-left tracking-wide text-neutral-500">
              {tab.question}
            </p>

            <div className="w-full flex items-center justify-end">
              <TooltipButton
                content={isPlaying ? "Stop" : "Start"}
                icon={
                  isPlaying ? (
                    <VolumeX className="min-w-5 min-h-5 text-muted-foreground" />
                  ) : (
                    <Volume2 className="min-w-5 min-h-5 text-muted-foreground" />
                  )
                }
                onClick={() => handlePlayQuestion(tab.question)}
              />
            </div>

            <RecordAnswer
              question={tab}
              isWebCam={isWebCam}
              setIsWebCam={setIsWebCam}
              questionIndex={i}
              totalQuestions={questions.length}
              onQuestionAnswered={() => handleQuestionAnswered(tab.question)}
              onSkipQuestion={handleSkipQuestion}
              isAnswered={answeredQuestions.has(tab.question)}
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};
