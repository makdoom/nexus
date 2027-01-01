import { X } from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "cn";

const Tab = ({ title, isActive }: { title: string; isActive: boolean }) => {
  return (
    <Button
      className={cn(
        "text-xs font-normal px-2.5 flex items-center bg-transparent border border-border hover:bg-secondary/50 max-w-40",
        isActive && "bg-secondary hover:bg-secondary",
      )}
    >
      <div className="size-2 rounded-full bg-green-500" />
      <span
        className={cn(
          "truncate max-w-40 text-muted-foreground",
          isActive && "text-primary/80",
        )}
      >
        {title}
      </span>
      <X
        className={cn(
          "size-3 text-muted-foreground",
          isActive && "text-primary/80",
        )}
      />
    </Button>
  );
};

export default Tab;
