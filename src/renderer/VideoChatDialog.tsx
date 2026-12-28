import { ConfigurationSchema } from 'config/configSchema';
import { RendererVideo } from 'main/types';
import { Dispatch, RefObject, SetStateAction } from 'react';
import { Cloud } from 'lucide-react';
import { getLocalePhrase, Language } from 'localisation/translations';
import { Phrase } from 'localisation/phrases';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from './components/Dialog/Dialog';
import ConfirmChatNamePrompt from './ConfirmChatNamePrompt';
import VideoChat from './VideoChat';
import type { VideoPlayerRef } from './VideoPlayer';

interface IProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  video: RendererVideo | undefined;
  config: ConfigurationSchema;
  setConfig: Dispatch<SetStateAction<ConfigurationSchema>>;
  language: Language;
  deletePermissions: boolean;
  videoPlayerRef: RefObject<VideoPlayerRef | null>;
}

const VideoChatDialog = (props: IProps) => {
  const {
    open,
    onOpenChange,
    video,
    config,
    setConfig,
    language,
    deletePermissions,
    videoPlayerRef,
  } = props;

  const renderChat = () => {
    if (!video) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-y-2 text-center text-sm font-bold text-foreground">
          <Cloud size={35} />
          {getLocalePhrase(language, Phrase.ChatUploadToCloudText)}
        </div>
      );
    }

    if (config.cloudAccountName !== config.chatUserNameAgreed) {
      return (
        <ConfirmChatNamePrompt
          cloudAccountName={config.cloudAccountName}
          setConfig={setConfig}
          language={language}
        />
      );
    }

    return (
      <VideoChat
        key={video.videoName}
        videoPlayerRef={videoPlayerRef}
        video={video}
        language={language}
        deletePermissions={deletePermissions}
      />
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(600px,calc(100vh-4rem))] max-w-[500px] flex-col gap-3 p-4">
        <DialogHeader className="pr-8">
          <DialogTitle className="mb-0">Chat</DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-y-2">
          {renderChat()}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default VideoChatDialog;
