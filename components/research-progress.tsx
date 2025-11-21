"use client";

import { memo } from "react";
import { Loader2, SearchCheck, Lightbulb, Pencil, CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export interface ResearchStage {
  stage: "planning" | "researching" | "analyzing" | "writing" | "complete";
  currentSource?: string;
  progress?: number;
  total?: number;
  message?: string;
}

interface ResearchProgressProps {
  researchStage: ResearchStage | null;
  className?: string;
}

const stageConfig = {
  planning: {
    icon: Lightbulb,
    label: "계획 수립",
    color: "text-blue-500",
    bgColor: "bg-blue-500/10",
  },
  researching: {
    icon: SearchCheck,
    label: "리서치 중",
    color: "text-purple-500",
    bgColor: "bg-purple-500/10",
  },
  analyzing: {
    icon: Loader2,
    label: "분석 중",
    color: "text-amber-500",
    bgColor: "bg-amber-500/10",
  },
  writing: {
    icon: Pencil,
    label: "작성 중",
    color: "text-green-500",
    bgColor: "bg-green-500/10",
  },
  complete: {
    icon: CheckCircle2,
    label: "완료",
    color: "text-emerald-500",
    bgColor: "bg-emerald-500/10",
  },
};

export const ResearchProgress = memo(function ResearchProgress({
  researchStage,
  className,
}: ResearchProgressProps) {
  if (!researchStage || researchStage.stage === "complete") {
    return null;
  }

  const config = stageConfig[researchStage.stage];
  const Icon = config.icon;
  const progressPercentage =
    researchStage.progress && researchStage.total
      ? (researchStage.progress / researchStage.total) * 100
      : undefined;

  return (
    <Card className={cn("border-primary/20 shadow-md animate-in fade-in-0 slide-in-from-top-2", className)}>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-start gap-3">
          <div className={cn("rounded-full p-2 flex-shrink-0", config.bgColor)}>
            <Icon
              className={cn("h-4 w-4", config.color, {
                "animate-spin": researchStage.stage === "analyzing",
              })}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className={cn("text-sm font-semibold", config.color)}>
                {config.label}
              </h4>
              {progressPercentage !== undefined && (
                <span className="text-xs text-muted-foreground font-medium">
                  {researchStage.progress} / {researchStage.total}
                </span>
              )}
            </div>

            {researchStage.message && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {researchStage.message}
              </p>
            )}

            {researchStage.currentSource && (
              <p className="text-xs text-primary/70 font-mono truncate">
                📄 {researchStage.currentSource}
              </p>
            )}

            {progressPercentage !== undefined && (
              <Progress value={progressPercentage} className="h-1.5" />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
});
