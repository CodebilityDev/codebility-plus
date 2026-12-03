import type { Area } from "react-easy-crop";

import { clampCropToImage } from "@/utils/global/prepare-image-file";

export const createImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", () => reject(new Error("Image failed to load")));
    image.setAttribute("crossOrigin", "anonymous"); // needed to avoid cross-origin issues on CodeSandbox
    image.src = url;
  });

export function getRadianAngle(degreeValue: number) {
  return (degreeValue * Math.PI) / 180;
}

/**
 * Returns the new bounding area of a rotated rectangle.
 */
export function rotateSize(width: number, height: number, rotation: number) {
  const rotRad = getRadianAngle(rotation);

  return {
    width:
      Math.abs(Math.cos(rotRad) * width) + Math.abs(Math.sin(rotRad) * height),
    height:
      Math.abs(Math.sin(rotRad) * width) + Math.abs(Math.cos(rotRad) * height),
  };
}

/**
 * This function was adapted from the one in the ReadMe of https://github.com/DominicTobias/react-image-crop
 */
export default async function getCroppedImg(
  imageSrc: any,
  pixelCrop: Area | null,
  rotation = 0,
  flip = { horizontal: false, vertical: false },
): Promise<{
  url: string;
  file: File;
}> {
  if (!pixelCrop) {
    return Promise.reject(new Error("PixelCrop is null"));
  }

  const image = await createImage(imageSrc as string);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return Promise.reject(new Error("Canvas context is null"));
  }

  const rotRad = getRadianAngle(rotation);

  // calculate bounding box of the rotated image
  const { width: bBoxWidth, height: bBoxHeight } = rotateSize(
    image.width,
    image.height,
    rotation,
  );

  // set canvas size to match the bounding box
  canvas.width = bBoxWidth;
  canvas.height = bBoxHeight;

  // translate canvas context to a central location to allow rotating and flipping around the center
  ctx.translate(bBoxWidth / 2, bBoxHeight / 2);
  ctx.rotate(rotRad);
  ctx.scale(flip.horizontal ? -1 : 1, flip.vertical ? -1 : 1);
  ctx.translate(-image.width / 2, -image.height / 2);

  // draw rotated image
  ctx.drawImage(image, 0, 0);

  const safeCrop = clampCropToImage(pixelCrop, {
    width: image.width,
    height: image.height,
  });

  if (!safeCrop) {
    return Promise.reject(
      new Error("Adjust the crop so the whole frame stays inside the image."),
    );
  }

  const croppedCanvas = document.createElement("canvas");

  const croppedCtx = croppedCanvas.getContext("2d");

  if (!croppedCtx) {
    return Promise.reject(new Error("Cropped canvas context is null"));
  }

  // Set the size of the cropped canvas
  croppedCanvas.width = safeCrop.width;
  croppedCanvas.height = safeCrop.height;

  // Draw the cropped image onto the new canvas
  croppedCtx.drawImage(
    canvas,
    safeCrop.x,
    safeCrop.y,
    safeCrop.width,
    safeCrop.height,
    0,
    0,
    safeCrop.width,
    safeCrop.height,
  );

  return new Promise((resolve, reject) => {
    croppedCanvas.toBlob((file) => {
      if (file) {
        const fileWithProperties = new File([file], "croppedImage.jpeg", {
          type: "image/jpeg",
          lastModified: Date.now(),
        });
        resolve({
          url: URL.createObjectURL(fileWithProperties),
          file: fileWithProperties,
        });
      } else {
        reject(new Error("File is null"));
      }
    }, "image/jpeg");
  });
}
