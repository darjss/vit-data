const countImages = async () => {
    const products = await Bun.file("products-final.json").json();
    let totalImages = 0;
    for (const product of products) {
        totalImages += product.images.length;
    }
    console.log(totalImages);
    return totalImages;
}

// const findRepeatedImages = async () => {
//     const products = await Bun.file("products-final.json").json();
//     const images = products.flatMap(product => product.images);
//     const repeatedImages = images.filter((image, index, self) =>
//         self.indexOf(image) !== index
//     );
//     const repeatedImagesSet = new Set(repeatedImages);
//     console.log(repeatedImagesSet);
//     Bun.write("repeated-images.json", JSON.stringify(Array.from(repeatedImagesSet), null, 2));
//     return Array.from(repeatedImagesSet);
// }

await countImages();
