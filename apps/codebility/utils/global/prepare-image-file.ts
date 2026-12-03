export interface PixelCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageSize {
  width: number;
  height: number;
}

export interface PrepareImageOptions {
  aspect?: number;
  maxWidth?: number;
  mimeType?: "image/jpeg" | "image/png" | "image/webp";
  quality?: number;
}

export function clampCropToImage(
  crop: PixelCrop,
  image: ImageSize,
): PixelCrop | null {
  if (
    !Number.isFinite(crop.x) ||
    !Number.isFinite(crop.y) ||
    !Number.isFinite(crop.width) ||
    !Number.isFinite(crop.height) ||
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height)
  ) {
    return null;
  }

  const x = Math.max(0, Math.round(crop.x));
  const y = Math.max(0, Math.round(crop.y));
  const width = Math.min(image.width - x, Math.round(crop.width));
  const height = Math.min(image.height - y, Math.round(crop.height));

  if (width <= 0 || height <= 0) return null;
  if (
    Math.abs(x - crop.x) > 1 ||
    Math.abs(y - crop.y) > 1 ||
    Math.abs(width - crop.width) > 1 ||
    Math.abs(height - crop.height) > 1
  ) {
    return null;
  }

  return { x, y, width, height };
}

export function calculateCoverCrop(
  width: number,
  height: number,
  aspect: number,
): PixelCrop {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(aspect) ||
    width <= 0 ||
    height <= 0 ||
    aspect <= 0
  ) {
    throw new Error("Invalid image or aspect ratio.");
  }

  const sourceAspect = width / height;

  if (sourceAspect > aspect) {
    const cropWidth = Math.max(1, Math.round(height * aspect));

    return {
      x: Math.round((width - cropWidth) / 2),
      y: 0,
      width: cropWidth,
      height,
    };
  }

  const cropHeight = Math.max(1, Math.round(width / aspect));

  return {
    x: 0,
    y: Math.round((height - cropHeight) / 2),
    width,
    height: cropHeight,
  };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The image could not be loaded."));
    };
    image.src = url;
  });
}

export async function prepareImageFile(
  file: File,
  options: PrepareImageOptions = {},
): Promise<File> {
  if (typeof document === "undefined") {
    throw new Error("Image processing requires a browser.");
  }

  const image = await loadImage(file);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;

  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("The image has no readable dimensions.");
  }

  const targetAspect = options.aspect ?? sourceWidth / sourceHeight;
  const crop = calculateCoverCrop(sourceWidth, sourceHeight, targetAspect);
  const targetWidth = Math.max(
    1,
    Math.round(Math.min(crop.width, options.maxWidth ?? crop.width)),
  );
  const targetHeight = Math.max(1, Math.round(targetWidth / targetAspect));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Image processing is not available.");
  }

  canvas.width = targetWidth;
  canvas.height = targetHeight;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, targetWidth, targetHeight);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    targetWidth,
    targetHeight,
  );

  const mimeType = options.mimeType ?? "image/jpeg";
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error("The image could not be prepared."));
      },
      mimeType,
      options.quality ?? 0.92,
    );
  });

  const extension =
    mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";

  return new File([blob], baseName + "." + extension, {
    type: mimeType,
    lastModified: Date.now(),
  });
}
