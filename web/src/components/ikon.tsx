// Satu pintu untuk semua ikon. Gambarnya dari Phosphor Icons (MIT), satu gaya. Ikon kecil memakai garis tebal agar
// tetap tegas, ikon besar memakai garis biasa, dan menu aktif memakai versi terisi.
import type { Icon, IconProps } from "@phosphor-icons/react";
import {
  ArrowCounterClockwiseIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpRightIcon, ArrowsClockwiseIcon, BellIcon,
  CalendarBlankIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, CaretUpDownIcon, ChartBarIcon,
  ChartPieSliceIcon, CheckIcon, CircleNotchIcon, ClipboardTextIcon, RobotIcon, CornersOutIcon,
  DownloadSimpleIcon, EraserIcon, EyeIcon, EyeSlashIcon, FileMagnifyingGlassIcon, FileTextIcon, FilesIcon,
  FlaskIcon, GitBranchIcon, GlobeIcon, InfoIcon, ListIcon, LockIcon, MagnifyingGlassIcon,
  MapPinAreaIcon, MapPinIcon, PlantIcon, NotePencilIcon, PackageIcon, PlusIcon, SealCheckIcon,
  SignOutIcon, SlidersHorizontalIcon, SquaresFourIcon, StackIcon, TrashIcon, TreeStructureIcon,
  UploadSimpleIcon, UserCheckIcon, UserCircleIcon, XIcon,
} from "@phosphor-icons/react/dist/ssr";

function ikon(Gambar: Icon, arah?: "kiri" | "kanan") {
  function Ikon({ size = 24, className, ...rest }: IconProps) {
    return <Gambar size={size} weight={Number(size) >= 28 ? "regular" : "bold"} aria-hidden={rest["aria-label"] ? undefined : true} data-arah={arah} {...rest}
      className={"ikon" + (className ? " " + className : "")} />;
  }
  return Ikon;
}

export const ArrowRight = ikon(ArrowRightIcon, "kanan");
export const ArrowLeft = ikon(ArrowLeftIcon, "kiri");
export const ArrowUpRight = ikon(ArrowUpRightIcon);
export const ChevronDown = ikon(CaretDownIcon);
export const ChevronLeft = ikon(CaretLeftIcon);
export const ChevronRight = ikon(CaretRightIcon);
export const ChevronsUpDown = ikon(CaretUpDownIcon);
export const X = ikon(XIcon);
export const Check = ikon(CheckIcon);
export const Plus = ikon(PlusIcon);
export const Search = ikon(MagnifyingGlassIcon);
export const Download = ikon(DownloadSimpleIcon);
export const Upload = ikon(UploadSimpleIcon);
export const RefreshCw = ikon(ArrowsClockwiseIcon);
export const RefreshCcw = ikon(ArrowCounterClockwiseIcon);
export const LoaderCircle = ikon(CircleNotchIcon);
export const List = ikon(ListIcon);
export const SlidersHorizontal = ikon(SlidersHorizontalIcon);
export const Scan = ikon(CornersOutIcon);
export const Layers = ikon(StackIcon);
export const Sparkles = ikon(RobotIcon);
export const LayoutDashboard = ikon(SquaresFourIcon);
export const Map = ikon(PlantIcon);
export const Package = ikon(PackageIcon);
export const PackageOpen = ikon(PackageIcon);
export const PackageSearch = ikon(MagnifyingGlassIcon);
export const GitBranch = ikon(GitBranchIcon);
export const Workflow = ikon(TreeStructureIcon);
export const CircleUserRound = ikon(UserCircleIcon);
export const UserRoundCheck = ikon(UserCheckIcon);
export const MapPin = ikon(MapPinIcon);
export const MapPinned = ikon(MapPinAreaIcon);
export const Globe2 = ikon(GlobeIcon);
export const FileText = ikon(FileTextIcon);
export const FileCheck2 = ikon(SealCheckIcon);
export const FileSearch = ikon(FileMagnifyingGlassIcon);
export const Files = ikon(FilesIcon);
export const ClipboardList = ikon(ClipboardTextIcon);
export const ClipboardCheck = ikon(ClipboardTextIcon);
export const ClipboardPaste = ikon(ClipboardTextIcon);
export const NotebookPen = ikon(NotePencilIcon);
export const CalendarDays = ikon(CalendarBlankIcon);
export const BadgeCheck = ikon(SealCheckIcon);
export const LockKeyhole = ikon(LockIcon);
export const Info = ikon(InfoIcon);
export const Bell = ikon(BellIcon);
export const FlaskConical = ikon(FlaskIcon);
export const Eraser = ikon(EraserIcon);
export const ChartPie = ikon(ChartPieSliceIcon);
export const ChartNoAxesColumn = ikon(ChartBarIcon);
export const LogOut = ikon(SignOutIcon);
export const Trash2 = ikon(TrashIcon);
export const Eye = ikon(EyeIcon);
export const EyeOff = ikon(EyeSlashIcon);
